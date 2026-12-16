import { Task, Recommendation, User } from '../models/index.js';
import { crud } from './crud.js';

export default crud(Task, ['title', 'course', 'type', 'dueDate', 'priority', 'hoursNeeded', 'done'], {
  sort: { dueDate: 1 },
  trash: 'task',
  afterDelete: async (task) => {
    await Recommendation.deleteMany({ task: task._id });
    // A deleted Blackboard item isn't imported again
    if (task.extUid) await User.updateOne({ _id: task.user }, { $push: { 'lms.ignored': { $each: [task.extUid], $slice: -3000 } } });
  },
});