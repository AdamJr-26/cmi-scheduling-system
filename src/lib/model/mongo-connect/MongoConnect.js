import mongoose from 'mongoose';

// Set MONGODB_URI in .env.local (e.g. an Atlas connection string).
// Falls back to a MongoDB server running on this machine.
const DEFAULT_MONGODB_URI = 'mongodb://127.0.0.1:27017/cmi_scheduler_system';

class MongoConnect {
  constructor() {
    this.MONGODB_URI = process.env.MONGODB_URI || DEFAULT_MONGODB_URI;
  }
  connect() {
    mongoose
      .connect(this.MONGODB_URI)
      .then(() => {
        console.log('[MONGODB] : connected--------------------');
      })
      .catch((error) => {
        console.error(`[MONGODB] :  ${error}`);
      });
  }
}

export default MongoConnect;
