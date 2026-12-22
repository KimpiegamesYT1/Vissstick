// Eén geluid uitrekenen: recept + vast zaad per naam en variant (elke keer hetzelfde resultaat), daarna op luidheid.
import { maakToeval, egaliseer } from './dsp.js';
import { RECEPTEN } from './recepten.js';
import { CATALOGUS } from './catalogus.js';

export function bouw(naam, variant = 0) {
  const recept = RECEPTEN[naam];
  if (!recept) throw new Error(`onbekend geluid: ${naam}`);
  let zaad = 2166136261;
  for (const c of `${naam}#${variant}`) zaad = Math.imul(zaad ^ c.charCodeAt(0), 16777619);
  const kanalen = recept(maakToeval(zaad), variant);
  return naam.startsWith('galm_') ? kanalen : egaliseer(kanalen, { rond: CATALOGUS[naam].lus });
}
