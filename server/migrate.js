const mongoose = require('mongoose');
const crypto = require('crypto');
require('dotenv').config();

const { User, Admin } = require('./models');

const MONGO_URI = process.env.MONGO_URL || 'mongodb://localhost:27017/whatsapp_crm_new';

async function runMigration() {
  console.log('Connecting to database:', MONGO_URI);
  await mongoose.connect(MONGO_URI);
  console.log('Connected.');

  try {
    console.log('--- Checking User Database Migration ---');
    const allUsers = await User.find({});
    console.log(`Found ${allUsers.length} total users in DB.`);
    
    // Check role, apiAccessKeyEnabled, and featuresEnabled properties
    let migratedCount = 0;
    for (const user of allUsers) {
      let changed = false;
      
      if (!user.apiKey) {
        user.apiKey = 'ic_' + crypto.randomBytes(24).toString('hex');
        changed = true;
        console.log(`- Generating API Key for ${user.email}`);
      }
      
      // Default missing or legacy admin roles in User collection to 'user' role
      // unless it was explicitly configured. Note: the separate Admin collection
      // is now the source of truth for admins.
      if (!user.role) {
        user.role = 'user';
        changed = true;
        console.log(`- Setting role to 'user' for ${user.email}`);
      }

      if (user.featuresEnabled?.templates === undefined || user.featuresEnabled?.bulkSender === undefined || user.featuresEnabled?.automation === undefined) {
        user.featuresEnabled = {
          templates: user.featuresEnabled?.templates !== false,
          bulkSender: user.featuresEnabled?.bulkSender !== false,
          automation: user.featuresEnabled?.automation !== false
        };
        changed = true;
      }

      if (user.apiAccessKeyEnabled === undefined) {
        user.apiAccessKeyEnabled = false;
        changed = true;
      }

      if (changed) {
        await user.save();
        migratedCount++;
      }
    }

    console.log(`Migration completed. Successfully updated ${migratedCount} users.`);

  } catch (err) {
    console.error('Error during migration:', err);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected.');
  }
}

runMigration();
