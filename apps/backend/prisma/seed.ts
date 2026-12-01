import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  RoleCode,
} from '@pos/shared';

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.restaurant.findFirst();
  if (existing) {
    console.log('Seed skipped: restaurant already exists.');
    return;
  }

  const restaurant = await prisma.restaurant.create({
    data: {
      name: 'Bistro Local POS',
      tagline: 'Standalone Fresh Kitchen & Dining',
      address: '101 Main Street, Local Town',
      phone: '+91-9876543210',
      taxId: 'GSTIN-29ABCDE1234F1Z5',
      currency: 'INR',
      taxRate: 5.0,
    },
  });

  const branch = await prisma.branch.create({
    data: {
      restaurantId: restaurant.id,
      name: 'Main Dining Hall',
      code: 'MAIN-01',
      address: 'Ground Floor, 101 Main Street',
      printerHost: '192.168.1.200',
      printerPort: 9100,
    },
  });

  // Permissions
  const permissionRecords = await Promise.all(
    ALL_PERMISSIONS.map((code) =>
      prisma.permission.create({
        data: { code, description: `Permission to ${code.replace(':', ' ')}` },
      }),
    ),
  );
  const permByCode = new Map(permissionRecords.map((p) => [p.code, p.id]));

  // Roles + RolePermissions
  const roleMap = new Map<RoleCode, string>();
  for (const roleCode of Object.values(RoleCode)) {
    const role = await prisma.role.create({
      data: {
        code: roleCode,
        name: roleCode.charAt(0) + roleCode.slice(1).toLowerCase(),
        description: `Default ${roleCode} role`,
      },
    });
    roleMap.set(roleCode, role.id);

    const perms = DEFAULT_ROLE_PERMISSIONS[roleCode];
    await prisma.rolePermission.createMany({
      data: perms.map((code) => ({
        roleId: role.id,
        permissionId: permByCode.get(code)!,
      })),
    });
  }

  // Staff Users: 1 Manager/Cashier ID, 1 Kitchen ID, Multiple Waiter IDs
  const users = [
    { username: 'manager', fullName: 'Aarav Sharma (Manager & Cashier)', pass: 'admin123', pin: '1111', role: RoleCode.MANAGER },
    { username: 'kitchen', fullName: 'Chef Vikram (Kitchen)', pass: 'kitchen123', pin: '4444', role: RoleCode.KITCHEN },
    { username: 'waiter1', fullName: 'Rohan Verma (Waiter 1)', pass: 'waiter123', pin: '3331', role: RoleCode.WAITER },
    { username: 'waiter2', fullName: 'Suman Das (Waiter 2)', pass: 'waiter123', pin: '3332', role: RoleCode.WAITER },
    { username: 'waiter3', fullName: 'Anita Roy (Waiter 3)', pass: 'waiter123', pin: '3333', role: RoleCode.WAITER },
  ];

  for (const u of users) {
    await prisma.user.create({
      data: {
        branchId: branch.id,
        roleId: roleMap.get(u.role)!,
        username: u.username,
        fullName: u.fullName,
        passwordHash: await bcrypt.hash(u.pass, 10),
        pinCode: u.pin,
      },
    });
  }

  // Dining Tables
  const tableSpecs = [
    { name: 'T1', capacity: 2 },
    { name: 'T2', capacity: 2 },
    { name: 'T3', capacity: 4 },
    { name: 'T4', capacity: 4 },
    { name: 'T5', capacity: 4 },
    { name: 'T6', capacity: 6 },
    { name: 'T7', capacity: 6 },
    { name: 'T8', capacity: 8 },
  ];
  await prisma.diningTable.createMany({
    data: tableSpecs.map((t) => ({ branchId: branch.id, ...t })),
  });

  // Ingredients + Stock
  const ingredientSpecs = [
    { name: 'Paneer', unit: 'kg', costPerUnit: 380, reorderLevel: 5, qty: 20 },
    { name: 'Chicken Breast', unit: 'kg', costPerUnit: 320, reorderLevel: 5, qty: 25 },
    { name: 'Basmati Rice', unit: 'kg', costPerUnit: 110, reorderLevel: 10, qty: 50 },
    { name: 'Wheat Flour', unit: 'kg', costPerUnit: 55, reorderLevel: 10, qty: 40 },
    { name: 'Tomato Puree', unit: 'L', costPerUnit: 90, reorderLevel: 5, qty: 18 },
    { name: 'Coffee Beans', unit: 'kg', costPerUnit: 750, reorderLevel: 2, qty: 8 },
    { name: 'Fresh Lime & Mint', unit: 'pcs', costPerUnit: 8, reorderLevel: 20, qty: 100 },
  ];
  const ingredientMap = new Map<string, string>();
  for (const ing of ingredientSpecs) {
    const created = await prisma.ingredient.create({
      data: {
        branchId: branch.id,
        name: ing.name,
        unit: ing.unit,
        costPerUnit: ing.costPerUnit,
        reorderLevel: ing.reorderLevel,
        stock: { create: { quantity: ing.qty } },
      },
    });
    ingredientMap.set(ing.name, created.id);
  }

  // Categories & Menu Items
  const starters = await prisma.menuCategory.create({
    data: { branchId: branch.id, name: 'Starters', sortOrder: 1 },
  });
  const mains = await prisma.menuCategory.create({
    data: { branchId: branch.id, name: 'Main Course', sortOrder: 2 },
  });
  const breads = await prisma.menuCategory.create({
    data: { branchId: branch.id, name: 'Breads & Rice', sortOrder: 3 },
  });
  const drinks = await prisma.menuCategory.create({
    data: { branchId: branch.id, name: 'Beverages', sortOrder: 4 },
  });

  const menuSpecs = [
    {
      categoryId: starters.id,
      name: 'Paneer Tikka',
      description: 'Char-grilled cottage cheese cubes marinated in yogurt & spices',
      price: 260,
      isVeg: true,
      prepTimeMinutes: 15,
      recipe: [{ ing: 'Paneer', qty: 0.25 }],
    },
    {
      categoryId: starters.id,
      name: 'Crispy Chicken Bites',
      description: 'Spiced boneless chicken tossed with garlic & herbs',
      price: 290,
      isVeg: false,
      prepTimeMinutes: 14,
      recipe: [{ ing: 'Chicken Breast', qty: 0.22 }],
    },
    {
      categoryId: mains.id,
      name: 'Paneer Butter Masala',
      description: 'Rich tomato & cashew gravy with soft paneer',
      price: 340,
      isVeg: true,
      prepTimeMinutes: 18,
      recipe: [
        { ing: 'Paneer', qty: 0.25 },
        { ing: 'Tomato Puree', qty: 0.15 },
      ],
    },
    {
      categoryId: mains.id,
      name: 'Butter Chicken',
      description: 'Classic tandoori chicken simmered in creamy makhani sauce',
      price: 390,
      isVeg: false,
      prepTimeMinutes: 20,
      recipe: [
        { ing: 'Chicken Breast', qty: 0.3 },
        { ing: 'Tomato Puree', qty: 0.18 },
      ],
    },
    {
      categoryId: breads.id,
      name: 'Garlic Butter Naan',
      description: 'Tandoor-baked leavened flatbread brushed with garlic butter',
      price: 75,
      isVeg: true,
      prepTimeMinutes: 8,
      recipe: [{ ing: 'Wheat Flour', qty: 0.12 }],
    },
    {
      categoryId: breads.id,
      name: 'Jeera Basmati Pulao',
      description: 'Fragrant cumin-tempered long-grain basmati rice',
      price: 180,
      isVeg: true,
      prepTimeMinutes: 12,
      recipe: [{ ing: 'Basmati Rice', qty: 0.2 }],
    },
    {
      categoryId: drinks.id,
      name: 'Fresh Lime Mint Cooler',
      description: 'Chilled sparkling limeade with crushed mint leaves',
      price: 110,
      isVeg: true,
      prepTimeMinutes: 5,
      recipe: [{ ing: 'Fresh Lime & Mint', qty: 2 }],
    },
    {
      categoryId: drinks.id,
      name: 'Artisan Cold Coffee',
      description: 'Double-shot espresso blended with chilled milk',
      price: 150,
      isVeg: true,
      prepTimeMinutes: 6,
      recipe: [{ ing: 'Coffee Beans', qty: 0.03 }],
    },
  ];

  for (const item of menuSpecs) {
    await prisma.menuItem.create({
      data: {
        categoryId: item.categoryId,
        name: item.name,
        description: item.description,
        price: item.price,
        isVeg: item.isVeg,
        prepTimeMinutes: item.prepTimeMinutes,
        recipes: {
          create: item.recipe.map((r) => ({
            ingredientId: ingredientMap.get(r.ing)!,
            quantity: r.qty,
          })),
        },
      },
    });
  }

  await prisma.expense.createMany({
    data: [
      { branchId: branch.id, category: 'Utilities', description: 'Electricity & Gas Cylinders', amount: 4200 },
      { branchId: branch.id, category: 'Supplies', description: 'Thermal Paper Rolls & Packaging', amount: 1150 },
    ],
  });

  console.log('Database seeded successfully for Bistro Local POS.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
