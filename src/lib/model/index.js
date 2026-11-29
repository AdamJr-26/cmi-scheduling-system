import mongoose from 'mongoose';
import { aggregatePaginate } from 'mongoose-aggregate-paginate-v2';
import MongoConnect from './mongo-connect/MongoConnect';

// mongoose-aggregate-paginate-v2 >=1.1 hoists every $match stage in front of
// the rest of the pipeline when useFacet is on. Our search pipelines $match on
// fields created by an earlier $addFields, so keep the pipeline order intact.
aggregatePaginate.options = { useFacet: false };
// import schema from "./schema";
import room from './schema/room-schema';
import teacher from './schema/teacher-schema';
import subject from './schema/subject-schema';
import schedule from './schema/schedule-schema';
import course from './schema/course-schema';

class Model extends MongoConnect {
  constructor() {
    super();
    this.connect();
    this.db = mongoose.connection;
    // model names
    this.modelNames = this.db.modelNames();

    // define mongoose model.
    this.Schedule = this.modelNames.includes('schedule')
      ? mongoose.model('schedule')
      : mongoose.model('schedule', schedule);

    this.Room = this.modelNames.includes('room')
      ? mongoose.model('room')
      : mongoose.model('room', room);

    this.Teacher = this.modelNames.includes('teacher')
      ? mongoose.model('teacher')
      : mongoose.model('teacher', teacher);

    this.Subject = this.modelNames.includes('subject')
      ? mongoose.model('subject')
      : mongoose.model('subject', subject);

    this.Course = this.modelNames.includes('course')
      ? mongoose.model('course')
      : mongoose.model('course', course);

    // this.db.close()
  }
}

export default Model;
