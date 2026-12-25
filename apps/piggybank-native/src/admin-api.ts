// The Admin and investor clients, by the names their screens use. The Admin one carries the staff token and reaches the endpoints
// in src/server/mobile-admin.ts that hold logic the door does not (ledger tables, referral keys, uploads).
export { getInvestorToken, investorApi, openApi, setInvestorToken, staffHttp as adminApi } from './session';
