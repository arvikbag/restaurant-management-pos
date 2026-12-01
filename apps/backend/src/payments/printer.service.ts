import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';

export interface ReceiptOrderData {
  restaurantName: string;
  branchName: string;
  address?: string | null;
  taxId?: string | null;
  currency: string;
  receiptNumber: string;
  orderNumber: number;
  tableName?: string | null;
  cashierName: string;
  paymentMethod: string;
  items: Array<{ name: string; quantity: number; unitPrice: number }>;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
}

@Injectable()
export class PrinterService {
  private readonly logger = new Logger(PrinterService.name);

  formatTextReceipt(data: ReceiptOrderData): string {
    const line = '----------------------------------------';
    const lines: string[] = [
      data.restaurantName.toUpperCase(),
      data.branchName,
      ...(data.address ? [data.address] : []),
      ...(data.taxId ? [`Tax ID: ${data.taxId}`] : []),
      line,
      `Receipt: ${data.receiptNumber}   Order #${data.orderNumber}`,
      `Table  : ${data.tableName || 'Takeaway'}`,
      `Cashier: ${data.cashierName}`,
      `Date   : ${new Date().toLocaleString()}`,
      line,
      'Item                     Qty      Amount',
      line,
      ...data.items.map((item) => {
        const name = item.name.slice(0, 22).padEnd(23, ' ');
        const qty = String(item.quantity).padStart(3, ' ');
        const amt = (item.unitPrice * item.quantity).toFixed(2).padStart(12, ' ');
        return `${name}${qty}${amt}`;
      }),
      line,
      `Subtotal:`.padEnd(26, ' ') + data.subtotal.toFixed(2).padStart(14, ' '),
      `Discount:`.padEnd(26, ' ') + `-${data.discountAmount.toFixed(2)}`.padStart(14, ' '),
      `Tax     :`.padEnd(26, ' ') + data.taxAmount.toFixed(2).padStart(14, ' '),
      line,
      `TOTAL (${data.currency}):`.padEnd(26, ' ') +
        data.totalAmount.toFixed(2).padStart(14, ' '),
      `Paid via: ${data.paymentMethod}`,
      line,
      '      Thank you for dining with us!     ',
      '',
    ];
    return lines.join('\n');
  }

  async saveReceiptToStorage(
    receiptNumber: string,
    receiptText: string,
  ): Promise<string> {
    const storageRoot = process.env.STORAGE_DIR || path.join(os.tmpdir(), 'bistro-pos-storage');
    const receiptsDir = path.join(storageRoot, 'receipts');
    await fs.mkdir(receiptsDir, { recursive: true });
    const filePath = path.join(receiptsDir, `${receiptNumber}.txt`);
    await fs.writeFile(filePath, receiptText, 'utf8');
    return filePath;
  }

  /**
   * Dispatches raw ESC/POS bytes to a LAN thermal printer if configured and reachable.
   */
  async sendToThermalPrinter(
    host: string | null | undefined,
    port: number | null | undefined,
    receiptText: string,
  ): Promise<boolean> {
    if (!host) return false;
    const targetPort = port || 9100;

    // ESC/POS init + text + feed + partial cut
    const escInit = Buffer.from([0x1b, 0x40]);
    const escCut = Buffer.from([0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x01]);
    const payload = Buffer.concat([escInit, Buffer.from(receiptText, 'utf8'), escCut]);

    return new Promise((resolve) => {
      const socket = new net.Socket();
      socket.setTimeout(1500);
      socket.connect(targetPort, host, () => {
        socket.write(payload, () => {
          socket.end();
          resolve(true);
        });
      });
      socket.on('error', (err) => {
        this.logger.warn(`Thermal printer ${host}:${targetPort} unreachable: ${err.message}`);
        socket.destroy();
        resolve(false);
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });
    });
  }
}
