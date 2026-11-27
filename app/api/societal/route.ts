import { societalCountries, type SocietalCountry } from '@/lib/server/societal-countries';
import { societalOptions, type SocietalMetric } from '@/lib/server/societal-options';
import { runSocietalForecast } from '@/lib/server/societal';

const json = (value:unknown,status=200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}});

export async function GET(request:Request) {
    const params = new URL(request.url).searchParams;
    const country = params.get('country'), metric = params.get('metric');
    if (!country || !Object.hasOwn(societalCountries,country) || !metric || !Object.hasOwn(societalOptions,metric)) {
        return json({error:'Select a listed country or economy and an equality indicator.'},400);
    }
    try {
        return json(await runSocietalForecast(country as SocietalCountry,metric as SocietalMetric,fetch,Date.now(),params.get('view') !== 'history'));
    } catch {
        return json({error:'The live World Bank release could not be verified and no unexpired verified copy is available. Please retry later.'},503);
    }
}
