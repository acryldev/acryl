// Registered, not private: a framed app holds two copies of the router (its own plugins/router and @acryldev/blends), and a middleware of one reads
// the request made by the other. With a private symbol methodNotAllowed turned every 404 behind it into a 500.
export const GET_MATCH_RESULT: unique symbol = Symbol.for('@acryldev/router/match-result')
