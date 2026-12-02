/** New market forecasts use fifteen daily closes or fifteen exchange sessions. */
export const HORIZON = 15;
export type MarketHorizon = 12 | typeof HORIZON;
