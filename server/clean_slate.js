import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
dotenv.config();

import User from './src/models/User.js';
import Role from './src/models/Role.js';
import Account from './src/models/Account.js';

async function connectPrimaryDB() {
  const uri = process.env.MONGODB_URI?.trim().replace(/^["']|["']$/g, '');
  if (!uri) {
    throw new Error('MONGODB_URI is not set in server/.env');
  }
  console.log('Connecting to MongoDB (Atlas)...');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });
  console.log(`✔ Connected to: ${mongoose.connection.host} / ${mongoose.connection.name}`);
}

async function wipeDatabase() {
  await connectPrimaryDB();
  const db = mongoose.connection.db;

  console.log('==========================================');
  console.log('Executing Clean Slate Database Wipe...');
  console.log('==========================================');

  const collectionsToWipe = [
    'products',
    'categories',
    'subcategories',
    'invoices',
    'payments',
    'customers',
    'suppliers',
    'inventorytransactions',
    'accounttransactions',
    'activitylogs',
    'salesreturns',
    'expenses',
    'expensecategories',
    'purchases',
  ];

  for (const col of collectionsToWipe) {
    try {
      const res = await db.collection(col).deleteMany({});
      console.log(`✔ Cleared ${col}: ${res.deletedCount} records deleted`);
    } catch (e) {
      console.log(`Notice for ${col}: ${e.message}`);
    }
  }

  // Reset Account Balances to 0 (keep ledger accounts so POS checkout works cleanly)
  const accountRes = await Account.updateMany({}, { $set: { current_balance: 0, opening_balance: 0 } });
  console.log(`✔ Reset financial ledger accounts balance to ₹0 (${accountRes.modifiedCount} accounts reset)`);

  // Ensure billing-staff role exists with real permission slugs used by API middleware
  const billingPermissions = [
    'billing.pos',
    'billing.view',
    'billing.create',
    'billing.print',
    'billing.returns',
    'products.view',
    'categories.view',
    'customers.view',
    'customers.create',
    'customers.edit',
  ];

  await Role.findOneAndUpdate(
    { slug: 'billing-staff' },
    {
      $set: {
        name: 'Billing Staff',
        slug: 'billing-staff',
        description: 'POS billing counter, invoices, sales returns, and customers',
        is_system: true,
        status: 'active',
        permissions: billingPermissions,
      },
    },
    { upsert: true, new: true }
  );
  console.log('✔ Verified billing-staff role permissions');

  // Read passwords from environment if provided; otherwise preserve existing password hashes
  const adminPasswordEnv = process.env.ADMIN_PASSWORD;
  const billingPasswordEnv = process.env.BILLING_PASSWORD;

  // Remove ALL users except admin and billing (including superadmin and any demo staff)
  const deleteOtherUsers = await User.deleteMany({
    username: { $nin: ['admin', 'billing'] },
  });
  console.log(`✔ Removed ${deleteOtherUsers.deletedCount} other user account(s)`);

  // 1. Upsert Admin account
  const existingAdmin = await User.findOne({ username: 'admin' }).lean();
  const adminUpdate = {
    legacyId: 100,
    name: 'System Administrator',
    username: 'admin',
    email: 'admin@sasthasasti.com',
    role_slug: 'super-admin',
    role_name: 'Admin',
    department_name: 'Executive & Administration',
    status: 'active',
    customPermissions: [{ permission: '*', is_granted: true }],
    last_login_at: null,
    last_login_ip: null,
  };
  if (adminPasswordEnv) {
    adminUpdate.password = await bcrypt.hash(adminPasswordEnv, 10);
  } else if (!existingAdmin) {
    throw new Error('ADMIN_PASSWORD env var is required to create the admin user.');
  }
  await User.findOneAndUpdate(
    { username: 'admin' },
    { $set: adminUpdate },
    { upsert: true, new: true }
  );
  console.log(`✔ Admin account ready: username = "admin"${adminPasswordEnv ? ' (password updated)' : ' (existing password preserved)'}`);

  // 2. Upsert Billing account
  const existingBilling = await User.findOne({ username: 'billing' }).lean();
  const billingUpdate = {
    legacyId: 101,
    name: 'Billing Counter Staff',
    username: 'billing',
    email: 'billing@sasthasasti.com',
    role_slug: 'billing-staff',
    role_name: 'Billing',
    department_name: 'POS & Store Operations',
    status: 'active',
    customPermissions: billingPermissions.map((permission) => ({
      permission,
      is_granted: true,
    })),
    last_login_at: null,
    last_login_ip: null,
  };
  if (billingPasswordEnv) {
    billingUpdate.password = await bcrypt.hash(billingPasswordEnv, 10);
  } else if (!existingBilling) {
    throw new Error('BILLING_PASSWORD env var is required to create the billing user.');
  }
  await User.findOneAndUpdate(
    { username: 'billing' },
    { $set: billingUpdate },
    { upsert: true, new: true }
  );
  console.log(`✔ Billing account ready: username = "billing"${billingPasswordEnv ? ' (password updated)' : ' (existing password preserved)'}`);

  const remainingUsers = await User.find({}, { username: 1, role_slug: 1, role_name: 1, email: 1, status: 1 }).lean();
  console.log('==========================================');
  console.log('✅ DATABASE CLEANED SUCCESSFULLY');
  console.log('Remaining Users:', remainingUsers.length);
  remainingUsers.forEach((u, i) => {
    console.log(`${i + 1}. ${u.username} (${u.role_name} / ${u.role_slug}) - ${u.email} [${u.status}]`);
  });
  console.log('==========================================');

  await mongoose.disconnect();
  process.exit(0);
}

wipeDatabase().catch(async (err) => {
  console.error('❌ Wipe failed:', err);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
