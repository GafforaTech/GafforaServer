import { User } from './user.model.js';
export const findUser = (id: string) => User.findById(id);
