```markdown
# QuickCart

**Express self-scan retail checkout. Role-based cashier operations. Home delivery tracking.**

QuickCart is a multi-tenant retail and supermarket operations web application that lets shoppers self-scan and check out from their phones while giving store owners, managers, and staff a real-time workspace to verify carts, confirm payments, and manage delivery orders.

![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-000000?style=flat&logo=vercel)
[**Live Demo →**](https://quick-cart-gules-pi.vercel.app) · [**GitHub Repository**](https://github.com/shriram-io/QuickCart)

---
## Application Preview

### Customer Self-Scan & Checkout
<!-- Add screenshots when ready: screenshots/customer-checkout.png -->

### Cashier & Orders Queue
<!-- Add screenshots when ready: screenshots/orders-queue.png -->

### Store Team & Roles
<!-- Add screenshots when ready: screenshots/store-team-roles.png -->

---
## Features

- **Customer self-scan checkout:** Scan products, manage carts, and submit orders directly from a mobile browser.
- **Dual fulfillment modes:** Supports both in-store cashier verification (`in_store`) and home delivery (`delivery`) with live ETA updates.
- **Offline-resilient receipts:** Caches completed order receipts locally in the browser as a PWA.
- **Role-based workspaces:** Separate access levels for `owner`, `manager`, and `staff` enforced in both the UI and database.
- **Cashier & Order Desk:** Staff and managers review the Orders Queue, verify customer carts, confirm pending cashier payments, and update delivery ETAs.
- **Email-based team assignment:** Store owners assign or remove staff and managers by email address instead of manually looking up Supabase UUIDs.
- **Catalog & inventory management:** Dedicated workspace for store owners and managers to maintain products and stock.
- **Analytics & store settings:** Store profile, payment configuration, and performance views.

## Getting Started

### Requirements

- Node.js
- npm
- Git (optional)
- A Supabase project

### Installation

```bash
git clone [https://github.com/shriram-io/QuickCart.git](https://github.com/shriram-io/QuickCart.git)
cd QuickCart
npm install

```

### Environment Variables

Create a `.env.local` file in the root directory:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key

```

### Run Locally

```bash
npm run dev

```

Open the local URL printed by Vite in your browser.

### Verify the Project

Run the following commands:

```bash
npm run test
npm run lint
npm run build

```

Latest verified status:

* 21 automated tests passing across 6 test files (Vitest)
* ESLint checks passing
* TypeScript compilation and production build passing

## How to Use

### For Store Owners

1. Open [QuickCart](https://www.google.com/url?sa=E&source=gmail&q=https://quick-cart-gules-pi.vercel.app) and sign in with your owner account.
2. Go to **Admin & Staff → Store Profile** to configure your store details.
3. Ask new workers to create an account on QuickCart using their email and password.
4. Under **Store Team & Roles**, enter the worker's email address, select **Staff (Cashier & Verify)** or **Manager**, and click **Assign Role**.

### For Staff & Cashiers

1. Sign in to [QuickCart](https://www.google.com/url?sa=E&source=gmail&q=https://quick-cart-gules-pi.vercel.app) with your registered email and password.
2. Open the **Orders Queue** to verify customer carts, confirm pending cashier payments, and manage home delivery orders.

### For Customers

1. Open [QuickCart](https://www.google.com/url?sa=E&source=gmail&q=https://quick-cart-gules-pi.vercel.app) on your phone.
2. Scan products, choose **In-Store** or **Home Delivery** at checkout, and place your order.
3. View your digital receipt and live delivery ETA on the confirmation screen.

## Security and Database Architecture

QuickCart uses **Supabase PostgreSQL Row-Level Security (RLS)** on `public.store_members` to isolate store data across tenants.

* **`public.is_store_owner(p_store_id uuid)`** — A `SECURITY DEFINER` helper function that verifies store ownership without triggering recursive RLS checks on `store_members`.
* **`public.assign_store_member_by_email(p_store_id uuid, p_email text, p_role text)`** — Allows authenticated store owners to assign or update `staff` and `manager` roles by email without exposing `auth.users` to the browser.

Security recommendations:

* Never commit `.env.local` files or Supabase service-role keys.
* Only assign the `owner` or `manager` role to trusted team members.
* Review RLS policies before deploying schema changes to production.

## Supported Scope and Limitations

* New staff members must sign up for a QuickCart account before the store owner can assign them a role by email.
* Receipt caching stores completed receipts locally in the browser; clearing site data removes cached offline receipts.
* Built for multi-tenant store workflows using Supabase free-tier compatible architecture.

## Technology Stack

| Technology | Purpose |
| --- | --- |
| React | User interface |
| TypeScript | Type safety |
| Vite | Development and production build |
| Supabase | Authentication, PostgreSQL, RLS, and RPC functions |
| Vitest | Automated testing |
| ESLint | Code quality |
| Vercel | Production hosting and deployments |

## Role Access Matrix

| Role | Orders Queue & Home Delivery | Catalog & Inventory | Analytics & Store Profile | Team & Role Assignment |
| --- | --- | --- | --- | --- |
| `staff` | Yes | No | No | No |
| `manager` | Yes | Yes | Yes | No |
| `owner` | Yes | Yes | Yes | Yes |

## Support and Contact

* **Developer:** Shriram Rajhans
* **GitHub:** [@shriram-io](https://www.google.com/search?q=https://github.com/shriram-io)
* **Email:** shriram.project1@gmail.com

Please do not include passwords, API keys, or production credentials in support requests.

## License

This project is licensed under the **MIT License**. See the [LICENSE](https://www.google.com/search?q=LICENSE) file for details.

---

**QuickCart** · Built for faster, simpler supermarket checkout and store operations.

```

```
