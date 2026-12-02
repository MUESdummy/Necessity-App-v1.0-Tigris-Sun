import {worldConsensus} from '@/lib/core/public-consensus';
import {weatherLocation} from '@/lib/core/weather';
import {runWeatherForecast} from '@/lib/server/weather-data';
import {withDemoPrediction} from '@/lib/server/demo-preview';
import {db} from '@/lib/server/db';
import {failure,HttpError} from '@/lib/server/http';

export async function POST(request:Request) {
    const params=new URL(request.url).searchParams;
    const location=weatherLocation(params.get('target'),params.get('lat'),params.get('lon'));
    if(!location)return failure(new HttpError(400,'Choose a place or enter valid land coordinates.'));
    try{
        const selection=[location.latitude,location.longitude,location.timezone].join(',');
        return await withDemoPrediction(request,async()=>{
            const report=await runWeatherForecast(location,{database:db()});
            return {...report,publicConsensus:'kind' in report?worldConsensus.weatherSingle:worldConsensus.weather};
        },selection,'public-outlook');
    }catch(e){
        if(e instanceof HttpError)return failure(e);
        return failure(new HttpError(503,'The temperature outlook or its local climate history is unavailable. Try again later or choose another land location.'));
    }
}
