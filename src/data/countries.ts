import type { Country } from '../model/types';
import countries from './countries.json';

export const COUNTRIES = countries as Country[];
export const countryByCode = (code: string) => COUNTRIES.find(c => c.code === code);
