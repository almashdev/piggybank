import { registerScreens } from '../../nav';
import { AccountBusiness } from './AccountBusiness';
import { AccountCards } from './AccountCards';
import { AccountCardsItemReveal } from './AccountCardsItemReveal';
import { AccountCardsPhysical } from './AccountCardsPhysical';
import { AccountCases } from './AccountCases';
import { AccountConcierge } from './AccountConcierge';
import { AccountConfirm } from './AccountConfirm';
import { AccountDelete } from './AccountDelete';
import { AccountInvoicesItem } from './AccountInvoicesItem';
import { AccountPinReset } from './AccountPinReset';
import { AccountReferral } from './AccountReferral';
import { AccountRewards } from './AccountRewards';
import { AccountSecurity } from './AccountSecurity';
import { AccountSpending } from './AccountSpending';
import { AccountSubscriptions } from './AccountSubscriptions';
import { AccountTier } from './AccountTier';
import { AccountTopup } from './AccountTopup';
import { AccountTransactions } from './AccountTransactions';
import { AccountTransactionsItem } from './AccountTransactionsItem';
import { Doors } from '../Doors';
import { Settings } from './Settings';
import { Support } from './Support';
import { Updates, UpdatesItem } from './Updates';

// The customer screens that open on top of a tab by name: useNav().push('AccountCards', { ... }).
registerScreens({ AccountBusiness, AccountCards, AccountCardsItemReveal, AccountCardsPhysical, AccountCases, AccountConcierge, AccountConfirm, AccountDelete, AccountInvoicesItem, AccountPinReset, AccountReferral, AccountRewards, AccountSecurity, AccountSpending, AccountSubscriptions, AccountTier, AccountTopup, AccountTransactions, AccountTransactionsItem, Settings, Support, Updates, UpdatesItem, Doors });
