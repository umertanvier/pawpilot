import { questionListSchema } from '@pawpilot/shared';
import { apiRoute, parseId } from '@/server/api';
import { getQuestionList, saveQuestions } from '@/server/services/vet-bills';

export const GET = apiRoute({ auth: 'required' }, async ({ auth, params }) =>
  getQuestionList(auth!, parseId(params.id)),
);
/** Save edits: add your own questions, reorder, mark answered, note the answer. */
export const PUT = apiRoute(
  { auth: 'required', body: questionListSchema },
  async ({ auth, body, params }) => saveQuestions(auth!, parseId(params.id), body.questions),
);
