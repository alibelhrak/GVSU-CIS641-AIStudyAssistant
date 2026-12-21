import { StudyLog } from '../models/index.js';
import { crud } from './crud.js';

// focus-timer time may be general study, with no course
export default crud(StudyLog, ['course', 'date', 'hours'], { sort: { date: 1 }, trash: 'log', optionalCourse: true });
