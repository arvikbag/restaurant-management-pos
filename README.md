# Bistro POS — Lightweight Cloud Stack (Free Tier)

Lightweight, minimum-spec-friendly Restaurant Management System (Manager, Cashier, Waiter, Kitchen) built with **zero paid APIs**:

- **Frontend (`apps/web`)**: Next.js + Tailwind CSS + PWA + **Clerk** Auth → Deployed on **Vercel**
- **Backend (`apps/backend`)**: NestJS + Prisma + Socket.IO (Dockerized, 384MB RAM cap) → Deployed on **Render**
- **Database**: PostgreSQL → Hosted on **Supabase**

---

## Free-Tier Deployment Guide

### 1. Supabase (Database)
1. Create a free project on [supabase.com](https://supabase.com).
2. Copy both connection strings from **Project Settings → Database → Connection string**:
   - **Transaction Pooler (port `6543`, append `?pgbouncer=true`)** → `DATABASE_URL`
   - **Direct Connection (port `5432`)** → `DIRECT_URL`

### 2. Clerk (Authentication)
1. Create a free application on [clerk.com](https://clerk.com).
2. Copy:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (`pk_test_...`)
   - `CLERK_SECRET_KEY` (`sk_test_...`)

### 3. Push Code to GitHub
```bash
git init
git add .
git commit -m "Initial Bistro POS (Vercel + Render Docker + Supabase + Clerk)"
git branch -M main
git remote add origin https://github.com/<YOUR_USER>/<YOUR_REPO>.git
git push -u origin main
```

### 4. Render (Docker Backend)
1. In [render.com](https://render.com), click **New → Blueprint** (or **New → Web Service** using Docker) and select your GitHub repo (`render.yaml` is included).
2. Set Environment Variables on Render:
   - `DATABASE_URL` (Supabase pooler URL)
   - `DIRECT_URL` (Supabase direct URL)
   - `CLERK_SECRET_KEY`
   - `CORS_ORIGIN` (e.g. `https://your-app.vercel.app`)
   - `ALLOW_SELF_ROLE_ASSIGN=true`
3. Deploy — the Docker container automatically runs `prisma db push`, seeds initial restaurant/menu/tables, and starts NestJS on port `4000`.

### 5. Vercel (Next.js Frontend)
1. In [vercel.com](https://vercel.com), import your GitHub repo.
2. Set **Root Directory** to `apps/web`.
3. Add Environment Variables:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com/api/v1`
   - `NEXT_PUBLIC_SOCKET_URL=https://<your-render-service>.onrender.com`
4. Deploy — open your Vercel URL on any low-spec PC or phone (and use Chrome **Install / Add to Home Screen** for mobile app mode).
