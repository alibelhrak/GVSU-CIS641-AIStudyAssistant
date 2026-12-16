import { CalendarLink, Task, Recommendation } from '../models/index.js';
import { crud } from './crud.js';

export default crud(Task, ['title', 'course', 'type', 'dueDate', 'priority', 'hoursNeeded', 'done'], {
  sort: { dueDate: 1 },
  trash: 'task',
  afterDelete: async (task) => {
    await Recommendation.deleteMany({ task: task._id });
    // A deleted Blackboard item isn't imported again
    if (task.extUid) {
      await CalendarLink.updateMany(task.extCal ? { _id: task.extCal, user: task.user } : { user: task.user }, { $push: { ignored: { $each: [task.extUid], $slice: -3000 } } });
    }
  },
});