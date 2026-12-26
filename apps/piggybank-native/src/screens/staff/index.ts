import { registerScreens } from '../../nav';
import { Staff } from './Staff';
import { StaffAcademy } from './StaffAcademy';
import { StaffAcademyItem } from './StaffAcademyItem';
import { StaffActivity } from './StaffActivity';
import { StaffAgents } from './StaffAgents';
import { StaffAgreement } from './StaffAgreement';
import { StaffAlerts } from './StaffAlerts';
import { StaffBug } from './StaffBug';
import { StaffBugReport } from './StaffBugReport';
import { StaffBugReports } from './StaffBugReports';
import { StaffCardholders } from './StaffCardholders';
import { StaffCardholdersItem } from './StaffCardholdersItem';
import { StaffCases } from './StaffCases';
import { StaffChat } from './StaffChat';
import { StaffChatItem } from './StaffChatItem';
import { StaffDataChecks } from './StaffDataChecks';
import { StaffDisputes } from './StaffDisputes';
import { StaffGrowth } from './StaffGrowth';
import { StaffGuide } from './StaffGuide';
import { StaffInbox } from './StaffInbox';
import { StaffInboxItem } from './StaffInboxItem';
import { StaffLeads } from './StaffLeads';
import { StaffLeadsItem } from './StaffLeadsItem';
import { StaffLiveNow } from './StaffLiveNow';
import { StaffNotifications } from './StaffNotifications';
import { StaffPasskeys } from './StaffPasskeys';
import { StaffReviews } from './StaffReviews';
import { StaffSearch } from './StaffSearch';
import { StaffShipments } from './StaffShipments';
import { StaffSocial } from './StaffSocial';
import { StaffTodos } from './StaffTodos';
import { StaffTownhall } from './StaffTownhall';
import { StaffVisitors } from './StaffVisitors';

// Every team screen by the name the site's route maps to in parity.json; a screen opens another with useNav().push(name, params).
registerScreens({ Staff, StaffAcademy, StaffAcademyItem, StaffActivity, StaffAgents, StaffAgreement, StaffAlerts, StaffBug, StaffBugReport, StaffBugReports, StaffCardholders, StaffCardholdersItem, StaffCases, StaffChat, StaffChatItem, StaffDataChecks, StaffDisputes, StaffGrowth, StaffGuide, StaffInbox, StaffInboxItem,
  StaffLeads, StaffLeadsItem, StaffLiveNow, StaffNotifications, StaffPasskeys, StaffReviews, StaffSearch, StaffShipments, StaffSocial, StaffTodos, StaffTownhall, StaffVisitors });
