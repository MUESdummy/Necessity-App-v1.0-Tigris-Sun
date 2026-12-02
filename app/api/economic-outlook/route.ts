import menu from '@/lib/core/economic-menu.json';
import {economicReport} from '@/lib/server/economic-source';
import {withDemoPrediction} from '@/lib/server/demo-preview';
import {body,failure,HttpError,json} from '@/lib/server/http';
import type {SocietalCountry} from '@/lib/server/societal-countries';

export function GET(){return json(menu);}
export async function POST(request:Request){
    try {
        const {country}=await body(request);
        if(typeof country!=='string'||!menu.options.some(x=>x.code===country))
            throw new HttpError(400,'Choose an economy in the list.');
        return await withDemoPrediction(request,async()=>{
            try{return await economicReport(country as SocietalCountry,new Date(),request.signal);}
            catch{throw new HttpError(503,'The dated price and economic records could not support a fresh outlook. Try again after the next release.');}
        },country,'public-outlook');
    } catch(error){return failure(error);}
}
