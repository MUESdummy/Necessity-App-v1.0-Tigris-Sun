import type {WeatherLocation} from './weather.ts';

export type MetWeatherDay={date:string;low:number;high:number;precipitation:number};
export type MetWeatherResult={
    kind:'met';location:WeatherLocation;days:MetWeatherDay[];issuedAt:string;checkedAt:string;sourceUrl:string;
};
