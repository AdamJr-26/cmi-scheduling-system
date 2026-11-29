import mongoose from 'mongoose';
// importing a data-access module starts the connection
import '@/lib/model/data-access/Teacher';

/** The raw MongoDB database, waiting for the connection on a cold start. */
export default async function getDb() {
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connection.asPromise();
  }
  return mongoose.connection.db;
}
