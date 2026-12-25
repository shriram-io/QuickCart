# QuickCart

**Express self-scan retail checkout, role-based cashier operations, and home delivery tracking.**

QuickCart is a multi-tenant retail checkout platform that enables customers to scan products using their mobile devices, manage shopping carts, and complete checkout through supported store payment workflows. It also provides a centralized store operations workspace for managing staff, inventory, orders, payments, and delivery fulfillment.

Built with React, TypeScript, Vite, and Supabase, QuickCart combines a customer-facing shopping experience with role-based store management and database-level access control.

[![Live Demo](https://img.shields.io/badge/Live-Demo-0A7F43?style=flat-square)](https://quick-cart-gules-pi.vercel.app/)
[![React](https://img.shields.io/badge/React-TypeScript-3178C6?style=flat-square&logo=react)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Backend-Supabase-3FCF8E?style=flat-square&logo=supabase)](https://supabase.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

**Project Links**

- **Live Demo:** https://quick-cart-gules-pi.vercel.app/
- **Repository:** https://github.com/shriram-io/QuickCart
- **Issues:** https://github.com/shriram-io/QuickCart/issues

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Role Access Matrix](#role-access-matrix)
- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [Getting Started](#getting-started)
- [Database Security and RPC Reference](#database-security-and-rpc-reference)
- [How to Use](#how-to-use)
- [Supported Scope and Limitations](#supported-scope-and-limitations)
- [Verification Status](#verification-status)
- [Support and Contact](#support-and-contact)
- [License](#license)

---

## Overview

QuickCart provides two primary interfaces designed around different retail workflows.

### Shopper Experience

Customers can use their mobile devices to:

- Access a supermarket's shopping experience.
- Scan product barcodes.
- Add products to their shopping cart.
- Review their cart before checkout.
- Select an available payment workflow.
- Complete checkout through the configured store payment process.
- Receive an order confirmation.
- Follow home delivery orders through live ETA updates.
- Access locally cached receipt data when offline.

### Store Operations Workspace

QuickCart provides a dedicated workspace for supermarket owners, managers, and staff.

Depending on their assigned permissions, team members can:

- Verify customer shopping carts.
- Confirm pending payments.
- Manage in-store checkout operations.
- Process home delivery orders.
- Manage product catalogs and inventory.
- View store analytics.
- Configure store settings.
- Manage team access through registered email addresses.

The application uses multi-tenant architecture to separate store membership and enforce role-based access.

---

## Features

### Customer Checkout

- Mobile-oriented barcode scanning.
- Shopping cart management.
- Dedicated checkout interface.
- Support for configured payment methods.
- Order confirmation.

### Fulfillment Management

QuickCart supports two fulfillment modes:

- **In-store:** Customer orders undergo cashier verification.
- **Delivery:** Customers can place delivery orders and receive live ETA updates through the order confirmation interface.

### Offline Receipt Support

- Local receipt caching through the PWA receipt cache.
- Resilient access to previously cached receipt data when offline.

### Multi-Tenant RBAC

Three application roles control access to store operations:

- `owner`
- `manager`
- `staff`

Authorization is enforced through both application-level role checks and PostgreSQL Row-Level Security (RLS).

### Cashier and Order Desk

`StaffOrdersWorkspace` provides operational functionality for:

- Reviewing customer carts.
- Verifying shopping orders.
- Confirming pending payments.
- Managing home delivery orders.

### Team Management

`OwnerStoreAdmin` enables store owners to:

- Assign managers and staff using registered email addresses.
- Update team roles.
- Remove team members.
- Manage team membership without manually looking up authentication UUIDs.

### Catalog and Inventory

`OwnerCatalogInventory` provides the store catalog and inventory management interface.

### Store Analytics

`OwnerAnalyticsPanel` provides store analytics functionality.

### Store Configuration

`StoreSettingsPanel` provides store-level configuration functionality.

---

## Role Access Matrix

QuickCart uses role-based access control to distinguish operational responsibilities.

| Capability | Staff | Manager | Owner |
|---|:---:|:---:|:---:|
| Access staff workspace | Yes | Yes | Yes |
| Verify customer carts | Yes | Yes | Yes |
| Confirm pending payments | Yes | Yes | Yes |
| Manage delivery orders | Yes | Yes | Yes |
| Manage catalog and inventory | — | Yes | Yes |
| View store analytics | — | Yes | Yes |
| Configure store settings | — | Yes | Yes |
| Manage team membership | — | — | Yes |
| Assign staff and managers | — | — | Yes |
| Remove team members | — | — | Yes |

**Authorization note:** The matrix describes the intended operational role boundaries. Actual access is governed by the application's permission checks and PostgreSQL RLS policies.

---

## Architecture

QuickCart follows a frontend-and-backend architecture using Supabase as its managed backend platform.

### High-Level Architecture

```text
                    QUICKCART
                        |
             +----------+----------+
             |                     |
        Customer UI          Store Workspace
             |                     |
     +-------+-------+      +------+-------+
     |               |      |              |
  Scanner         Checkout  Staff Orders  Owner Panels
     |               |      |              |
     +---------------+------+--------------+
                        |
                  Supabase Client
                        |
              +---------+----------+
              |                    |
          Supabase Auth       PostgreSQL
                                   |
                         +---------+---------+
                         |                   |
                    Database RLS       SECURITY DEFINER
                         |                   |
                         +---------+---------+
                                   |
                         Tenant Data Access
```

### Source Directory

The application source is organized around the frontend, reusable components, and backend integration.

```text
QuickCart/
│
├── public/
│
├── src/
│   ├── components/
│   │   ├── customer/
│   │   │   ├── ScannerScreen
│   │   │   ├── CheckoutScreen
│   │   │   └── OrderConfirmationScreen
│   │   │
│   │   └── [store operations components]
│   │
│   ├── lib/
│   │   └── supabase
│   │
│   ├── [application modules]
│   │
│   └── [application entry points]
│
├── supabase/
│   ├── functions/
│   └── [database configuration]
│
├── .env.local
├── .gitignore
├── package.json
├── tsconfig.json
├── vite.config.ts
├── eslint.config.js
└── README.md
```

The tree highlights known application areas and intentionally does not claim an exhaustive list of source files.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| React | Component-based user interface |
| TypeScript | Static typing and application reliability |
| Vite | Development server and production bundling |
| Supabase Auth | Authentication |
| Supabase PostgreSQL | Relational database |
| PostgreSQL RLS | Database-level authorization |
| SECURITY DEFINER RPCs | Controlled privileged database operations |
| Vitest | Automated unit testing |
| ESLint | Code quality and linting |
| Vercel | Application deployment and hosting |

---

## Getting Started

Follow these steps to run QuickCart locally.

### Requirements

Install the following tools:

- [Node.js](https://nodejs.org/) (LTS recommended)
- npm (included with Node.js)
- [Git](https://git-scm.com/)
- A Supabase project with the required database configuration.

### Installation

Clone the repository:

```bash
git clone https://github.com/shriram-io/QuickCart.git
```

Navigate into the project:

```bash
cd QuickCart
```

Install dependencies:

```bash
npm install
```

### Environment Variables

Create a `.env.local` file in the project root.

Add the following environment variables:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Replace the placeholder values with the corresponding credentials from your Supabase project.

**Security considerations:**

- Never commit `.env.local` to Git.
- Never expose Supabase service-role keys in frontend code.
- Use the Supabase anon/publishable key intended for browser clients.
- Enforce authorization through PostgreSQL RLS rather than relying exclusively on frontend checks.

### Local Development

Start the Vite development server:

```bash
npm run dev
```

Vite will display the local development URL in the terminal.

Open that URL in your browser to access QuickCart.

### Quality Checks

Run the automated test suite:

```bash
npx vitest run
```

Run ESLint:

```bash
npm run lint
```

Run the TypeScript and production build checks:

```bash
npm run build
```

The production build command executes:

```bash
tsc -b && vite build
```

---

## Database Security and RPC Reference

QuickCart uses PostgreSQL Row-Level Security and controlled database functions to enforce multi-tenant authorization.

### 1. `public.is_store_owner(p_store_id uuid)`

**Purpose:** Verify whether the authenticated user owns a specified store.

**Function characteristics:**

- Implemented as a `SECURITY DEFINER` function.
- Accepts a store UUID.
- Checks store ownership.
- Supports ownership checks without triggering recursive RLS evaluation on `public.store_members`.

**Why it matters:**

RLS policies that query the same membership table they protect can create recursive policy evaluation problems.

A carefully scoped `SECURITY DEFINER` helper provides a controlled way to perform ownership verification without that recursion.

### 2. `public.assign_store_member_by_email(p_store_id uuid, p_email text, p_role text)`

**Purpose:** Allow authenticated store owners to assign or update team membership using a registered email address.

**Supported roles:**

- `staff`
- `manager`

**Function characteristics:**

- Implemented as a `SECURITY DEFINER` function.
- Accepts a store UUID, registered email address, and role.
- Allows owners to manage team membership without requiring authentication UUID lookup in the client.
- Avoids exposing the `auth.users` table directly to frontend code.

**Expected authorization boundary:**

Only authenticated store owners should be permitted to perform this operation.

### Security Notes

QuickCart uses multiple authorization layers:

1. **Authentication:** Supabase Auth identifies authenticated users.
2. **Application authorization:** Role checks control access to application workspaces and operations.
3. **Database authorization:** PostgreSQL RLS policies restrict access to tenant data.
4. **Privileged operations:** SECURITY DEFINER functions provide controlled database operations.

Security-definer functions must be carefully configured.

In particular:

- Validate the authenticated caller inside privileged functions.
- Restrict function execution privileges to appropriate roles.
- Use a controlled `search_path`.
- Fully qualify sensitive database object references.
- Validate input parameters.
- Avoid granting unnecessary permissions.

Frontend role checks must never be treated as a replacement for database authorization.

---

## How to Use

### Store Owners

1. Access the QuickCart application.
2. Authenticate using the configured Supabase authentication workflow.
3. Access the store operations workspace.
4. Configure store settings.
5. Manage the product catalog and inventory.
6. Invite or assign team members using their registered email addresses.
7. Assign appropriate manager or staff roles.
8. Review store analytics.
9. Monitor customer orders and fulfillment operations.

### Staff and Cashiers

1. Access the application using an assigned team account.
2. Open the staff workspace.
3. Review incoming customer orders.
4. Verify customer shopping carts.
5. Confirm pending payments where applicable.
6. Process in-store verification workflows.
7. Manage assigned home delivery orders.

### Customers

1. Open the QuickCart shopping experience.
2. Access the relevant supermarket.
3. Scan product barcodes using the scanner interface.
4. Add products to the shopping cart.
5. Review the cart.
6. Proceed to checkout.
7. Select an available payment method.
8. Complete the configured checkout process.
9. Access the order confirmation.
10. For delivery orders, follow available delivery ETA updates.
11. Access cached receipt data when offline, provided the receipt was previously cached.

---

## Supported Scope and Limitations

QuickCart currently implements the documented customer checkout, store operations, and delivery workflows.

The following boundaries are important:

- **Store configuration:** Available payment methods depend on the supermarket's configured payment settings.
- **Authentication:** Team membership operations depend on registered email addresses and authenticated accounts.
- **Role permissions:** Access depends on assigned roles and corresponding application/database authorization.
- **Barcode scanning:** Successful product identification depends on supported barcode scanning and the availability of corresponding catalog entries.
- **Offline functionality:** Local receipt caching provides offline resilience for cached receipt data; it does not imply complete offline shopping or checkout.
- **Delivery tracking:** ETA updates are provided through the order confirmation workflow. This should not be interpreted as GPS-based live vehicle tracking.
- **Database configuration:** A correctly configured Supabase project, including the required schema, RLS policies, and RPC functions, is necessary for backend operations.
- **Payment processing:** Checkout supports configured payment workflows. This documentation does not claim support for every payment gateway or payment provider.
- **POS integration:** This README does not claim an active third-party POS integration.

QuickCart's functionality depends on the deployed frontend and its corresponding Supabase configuration.

---

## Verification Status

The following checks have been verified for the project.

<badge color="success">Passing</badge> **Automated verification**

| Verification | Result |
|---|---|
| Automated unit tests | 21 passing |
| Test files | 6 |
| Vitest | Passing |
| ESLint | Passing |
| TypeScript (`tsc -b`) | Passing |
| Vite production build | Passing |

### Verified Test Suites

The 21 automated unit tests are distributed across the following six test files:

| Test Suite | Coverage Area |
|---|---|
| `csvCatalog` | CSV catalog functionality |
| `orderDomain` | Order domain logic |
| `paymentAdapter` | Payment adapter functionality |
| `storeEntry` | Store entry functionality |
| `tenantSubscription` | Tenant subscription functionality |
| `pwaReceiptCache` | Local receipt caching |

### Build Verification

The production build command:

```bash
npm run build
```

Executes:

```bash
tsc -b && vite build
```

Both TypeScript compilation and Vite production bundling have been verified successfully.

**Verification scope:** These results represent the documented automated checks. They do not establish that every production integration, deployment environment, or end-to-end retail workflow has been independently tested.

---

## Support and Contact

For bug reports, feature discussions, or technical questions, use the repository's GitHub Issues section.

- **Developer:** Shriram Rajhans
- **GitHub:** [@shriram-io](https://github.com/shriram-io)
- **Email:** shriram.project1@gmail.com
- **Repository:** https://github.com/shriram-io/QuickCart
- **Issues:** https://github.com/shriram-io/QuickCart/issues

When reporting a bug, include:

- A clear description of the issue.
- Steps to reproduce it.
- Expected behavior.
- Actual behavior.
- Relevant error messages or screenshots.

---

## License

QuickCart is licensed under the **MIT License**.

You are free to use, modify, distribute, and contribute to this project under the terms of the MIT License.

See the [LICENSE](LICENSE) file for complete license information.

---

**Built by [Shriram Rajhans](https://github.com/shriram-io).**
