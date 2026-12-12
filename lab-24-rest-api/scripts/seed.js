'use strict';

const bcrypt = require('bcryptjs');

const config = require('../config');
const { connectDb } = require('../db');
const { generateUsers } = require('../lib/seed');
const { User } = require('../models/user');

const COUNT = Number(process.argv[2]) || 100;

async function main() {
  const { client, db } = await connectDb();
  try {
    User.init(db);
    await User.ensureIndexes();

    const hashes = {
      admin: await bcrypt.hash('admin12345', config.auth.bcryptRounds),
      moderator: await bcrypt.hash('moderator123', config.auth.bcryptRounds),
      user: await bcrypt.hash('password123', config.auth.bcryptRounds),
    };

    const users = generateUsers(COUNT, hashes);
    await db.collection('users').deleteMany({});
    await db.collection('refresh_tokens').deleteMany({});
    await db.collection('users').insertMany(users);

    const byRole = users.reduce((acc, user) => {
      acc[user.role] = (acc[user.role] || 0) + 1;
      return acc;
    }, {});

    console.log(`[OK] База ${config.mongo.db}: вставлено ${users.length} пользователей`);
    console.log(`[OK] Роли: ${Object.entries(byRole).map(([role, n]) => `${role}=${n}`).join(', ')}`);
    console.log('[OK] Учётные записи для входа:');
    console.log('     admin@example.com     / admin12345      (admin)');
    console.log('     moderator@example.com / moderator123    (moderator)');
    console.log('     ivanov@example.com    / password123     (user)');
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exit(1);
});
