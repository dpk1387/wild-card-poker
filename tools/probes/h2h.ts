import { simulate } from '../src/engine/equity';
import { DEFAULT_RULES } from '../src/engine/rules';
const c = (s: string) => { const r = '23456789TJQKA'.indexOf(s[0].toUpperCase()); const u = 'cdhs'.indexOf(s[1]); return r * 4 + u; };
const run = (a: string[], b: string[]) => {
  const r = simulate({ hero: a.map(c), board: [], players: 2, known: [b.map(c)], variant: 'nlh', trials: 60000, seed: 9, fhOverFlush: true, rules: DEFAULT_RULES });
  const s = r.seats[0];
  console.log(a.join(''), 'vs', b.join(''), '→', ((s.frac / r.trials) * 100).toFixed(1) + '%');
};
run(['Ac','Ad'], ['Kc','Kd']);
run(['Ac','Ad'], ['3c','2d']);
run(['Ac','Kc'], ['7c','2d']);
run(['Ac','Ad'], ['7c','2d']);
run(['Kc','Kd'], ['7c','2d']);
