# QuickCart

**Express self-scan retail checkout. Role-based cashier operations. Home delivery tracking.**

QuickCart is a multi-tenant retail and supermarket operations platform that replaces checkout queues with mobile self-scan ordering for shoppers and a real-time **Cashier & Order Desk** for store owners, managers, and staff.

![Vercel](https://img.shields.io/badge/Hosted_on-Vercel-000000?style=flat&logo=vercel)
![React](https://img.shields.io/badge/React-TypeScript-3178C6?style=flat&logo=typescript)
![Supabase](https://img.shields.io/badge/Backend-Supabase-3FCF8E?style=flat&logo=supabase)
![Vitest](https://img.shields.io/badge/Tests-21_Passing-6E9F18?style=flat&logo=vitest)

[**Live Demo →**](https://quick-cart-gules-pi.vercel.app) · [**GitHub Repository**](https://github.com/shriram-io/QuickCart) · [**Report Issue**](https://github.com/shriram-io/QuickCart/issues)

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Role Access Matrix](#role-access-matrix)
- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [Getting Started](#getting-started)
- [Database Security & RPC Reference](#database-security--rpc-reference)
- [How to Use](#how-to-use)
- [Supported Scope & Limitations](#supported-scope--limitations)
- [Verification Status](#verification-status)
- [Support & Contact](#support--contact)
- [License](#license)

---

## Overview

Modern local supermarkets struggle with checkout congestion and fragmented staff tools. QuickCart provides a single web application serving two surfaces:

1. **Shopper Experience:** Mobile-friendly self-scan cart management, choice of in-store checkout or home delivery, and locally cached digital receipts.
2. **Store Operations Workspace:** Tenant-isolated workspace for `owner`, `manager`, and `staff` accounts to verify carts, confirm pending cashier payments, manage inventory, and assign team roles by email.

---

## Features

- **Customer self-scan checkout:** Scan products, manage carts, and place orders directly from a mobile browser.
- **Dual fulfillment modes:** Supports both in-store cashier verification (`in_store`) and home delivery (`delivery`) with live delivery ETA updates.
- **Offline-resilient receipts:** Caches completed receipts locally in the browser via PWA receipt caching.
- **Multi-tenant RBAC:** Role-based access across `owner`, `manager`, and `staff` enforced at both the UI layer and PostgreSQL Row-Level Security (RLS).
- **Cashier & Order Desk:** Real-time **Orders Queue** for verifying customer carts, confirming pending cashier payments, and handling home delivery fulfillment.
- **Email-based team management:** Store owners assign or remove staff and managers using registered QuickCart email addresses—no manual Supabase UUID lookup required.
- **Catalog & inventory management:** Dedicated workspace for maintaining store products and stock adjustments.
- **Analytics & store administration:** Store profile configuration, payment settings, and operational insights.

---

## Role Access Matrix

| Capability | `staff` | `manager` | `owner` |
|---|:---:|:---:|:---:|
| Orders Queue & Home Delivery | Yes | Yes | Yes |
| Catalog & Inventory | No | Yes | Yes |
| Analytics & Store Profile | No | Yes | Yes |
| Team & Role Assignment | No | No | Yes |

---

## Architecture

```text
┌────────────────────────────┐        HTTPS / WebSocket        ┌───────────────────────────────────┐
│   QuickCart Web App (PWA)  │ ◄─────────────────────────────► │            Supabase               │
│  React + TypeScript + Vite │                                 │  • Auth (Email/Password Sessions) │
│      Hosted on Vercel      │    supabase-js (RPC + Data)     │  • PostgreSQL + RLS Policies      │
└────────────────────────────┘                                 │  • SECURITY DEFINER RPC Functions │
                                                               └───────────────────────────────────┘
Key Source Modules
Directory tree

Tree

Code

src/

Copy path

App.tsx
Auth state, store resolution, role-gated workspace shell

Copy path

components/

Copy path

customer/

Copy path

ScannerScreen.tsx
Product scanning interface

Copy path

CheckoutScreen.tsx
Fulfillment selection & order submission

Copy path

OrderConfirmationScreen.tsx
Receipt display & delivery ETA tracking

Copy path

workspace/

Copy path

OwnerSidebarLayout.tsx
Role-aware workspace navigation

Copy path

StaffOrdersWorkspace.tsx
Orders Queue, cart verification & delivery desk

Copy path

OwnerCatalogInventory.tsx
Product catalog & inventory controls

Copy path

OwnerStoreAdmin.tsx
Store profile & email-based team role assignment

Copy path

OwnerAnalyticsPanel.tsx
Store performance metrics

Copy path

StoreSettingsPanel.tsx
Store configuration

Copy path

lib/

Copy path

supabase.ts
Supabase client initialization

Copy path

pwaReceiptCache.ts
Offline receipt caching utility

Copy path

storeEntry.ts
Store code resolution

Copy path

types/

Copy path

shopping.ts
Shared TypeScript domain models

Copy path

tests/

Copy path

unit/
Vitest unit test suites

Copy path
Technology Stack
Layer	Technology	Purpose
Frontend	React, TypeScript	Component architecture and static type safety
Build Tool	Vite	Local development server and production bundling
Backend	Supabase	Authentication, PostgreSQL database, RLS, and RPCs
Testing	Vitest	Automated unit testing
Code Quality	ESLint, tsc -b	Linting and TypeScript compilation checks
Hosting	Vercel	Production deployment from main
Getting Started
Requirements
Node.js

npm

Git

A Supabase project

Installation
Bash
git clone [https://github.com/shriram-io/QuickCart.git](https://github.com/shriram-io/QuickCart.git)
cd QuickCart
npm install
Environment Variables
Create a .env.local file in the repository root:

Code snippet
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
Local Development
Bash
npm run dev
Open the local URL printed by Vite in your browser.

Quality Checks
Bash
npm run lint    # ESLint checks
npm run test    # Vitest unit test suite
npm run build   # TypeScript compilation and Vite production build
Database Security & RPC Reference
QuickCart enforces tenant isolation using PostgreSQL Row-Level Security (RLS) on public.store_members. To avoid recursive policy evaluation and safely look up team members by email without exposing auth.users to the client, two SECURITY DEFINER database functions are used:

1. public.is_store_owner(p_store_id uuid)
Checks whether the authenticated user (auth.uid()) holds the owner role for the specified store without triggering RLS recursion on public.store_members.

2. public.assign_store_member_by_email(p_store_id uuid, p_email text, p_role text)
Allows authenticated store owners to assign or update staff and manager roles using a registered QuickCart email address.

Security recommendations:

Never commit .env.local files or Supabase service-role keys.

Grant owner and manager roles only to trusted team members.

Review RLS policies whenever modifying database tables or RPCs.

How to Use
Store Owners
Open QuickCart and sign in with your owner account.

Navigate to Admin & Staff → Store Profile to configure your store details.

Have new staff members sign up on QuickCart with their email and password.

Under Store Team & Roles, enter the worker's email address, select Staff (Cashier & Verify) or Manager, and click Assign Role.

Staff & Cashiers
Sign in to QuickCart using your registered email and password.

Open the Orders Queue to verify customer carts, confirm pending cashier payments, and manage delivery orders.

Customers
Open QuickCart on your mobile browser.

Scan products, choose In-Store or Home Delivery at checkout, and submit your order.

Review your digital receipt and delivery ETA on the confirmation screen.

Supported Scope & Limitations
Workers must have a registered QuickCart account before a store owner can assign them a role by email.

Cached receipts are stored locally in the browser; clearing browser storage removes offline receipts.

Database security relies on proper deployment of public.is_store_owner and public.assign_store_member_by_email in the target Supabase project.

Verification Status
Latest verified checks in repository:

Automated tests: 21 passing across 6 test files (vitest run)

tests/unit/csvCatalog.test.ts (4 tests)

tests/unit/orderDomain.test.ts (5 tests)

tests/unit/paymentAdapter.test.ts (4 tests)

tests/unit/storeEntry.test.ts (3 tests)

tests/unit/tenantSubscription.test.ts (3 tests)

tests/unit/pwaReceiptCache.test.ts (2 tests)

ESLint: Passing

Build: TypeScript compilation (tsc -b) and Vite production build passing

Support & Contact
Developer: Shriram Rajhans

GitHub: @shriram-io

Email: shriram.project1@gmail.com

Do not include passwords, API keys, or production credentials in support messages or issue reports.

License
This project is licensed under the MIT License. See the LICENSE file for details.
