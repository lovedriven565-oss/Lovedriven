import { FINISH, FORK, SPRINT } from './course';

export function village(home: boolean) {
  const end = home ? FINISH : SPRINT.end;
  return { end, tree: end + 11, fire: end + 8, resident: end + 5, fox: end + 4 };
}

export function homeSection(z: number, crossed: boolean) {
  if (z < 420) return 'Вершина';
  if (z < 1325) return 'Лесной вираж';
  if (z < 1680) return 'Лисья тропа';
  if (z < FORK.decision) return 'Развилка';
  if (z < FORK.merge) return crossed ? 'Лисий мост' : 'Еловый лес';
  if (z < 2750) return 'Ледяная река';
  if (z < 3650) return 'Ущелье';
  return 'Деревня';
}
