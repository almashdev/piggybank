import { registerScreens } from '../../nav';
import { Investor } from './Investor';
import { InvestorDocuments } from './InvestorDocuments';
import { InvestorRead } from './InvestorRead';
import { InvestorSignIn, PartnerDoor } from './InvestorSignIn';
import { InvestorUpdates } from './InvestorUpdates';
import { PartnersItemItem } from './PartnersItemItem';

registerScreens({ Investor, InvestorDocuments, InvestorRead, InvestorSignIn, InvestorUpdates, PartnersItemItem, PartnerDoor });
