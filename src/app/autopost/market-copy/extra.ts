import de from './de.json';
import fr from './fr.json';
import pt from './pt-br.json';

const catalogs: Record<string, Record<string, string>> = { de, fr, 'pt-br': pt };
export function extraMarketCopy(locale: string | null) {
  return locale && Object.hasOwn(catalogs, locale) ? catalogs[locale] : undefined;
}
