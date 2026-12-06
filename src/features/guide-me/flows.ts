// Guide me in PiggyBank (0039; kit guide-me, as the Almash site has it): one step file a workflow (flows/*.json). The
// steps name data-guide="..." elements on the live screens; flows.test.ts checks every name is there.
// docs/guide-me-coverage.md lists the coverage.
import type { Flow } from '@almash/kit/src/guide-me/engine.ts';
import answerCase from './flows/pb-answer-case.json';
import reportBug from './flows/pb-report-bug.json';
import holderTopup from './flows/pb-holder-topup.json';

export const FLOWS: Flow[] = [answerCase, reportBug, holderTopup] as Flow[];
