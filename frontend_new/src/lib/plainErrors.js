/**
 * Turns what a coding harness or a failed request reports into plain words:
 * what happened and what to do next. The original text is never thrown away;
 * the page shows it under "Technical details".
 */

// First match wins, so the more specific causes come first.
const HARNESS = [
  [/changed its own mode/i, (n) => [`${n} left read-only mode by itself`, 'OpenTriage stopped the chat to keep your files safe. Start a new chat, and choose “Allow edits” if you want changes.']],
  [/no edit mode that still asks/i, (n) => [`${n} can't edit safely from here`, 'It has no edit mode that asks before risky actions. Stay read-only here, or make the change in your terminal.']],
  [/credit|billing|payment required|insufficient (funds|balance)|\b402\b/i, (n) => [`The account ${n} uses is out of credit`, `Add credit or check billing with its AI provider, or sign ${n} in to another account.`]],
  [/rate.?limit|too many requests|\b429\b|quota|usage limit|(hit|reached) (your|the) .*limit|limit reached/i, (n) => [`${n} has reached its usage limit`, 'Wait for the limit to reset, or pick another model or harness.']],
  [/context (window|length)|prompt is too long|too many tokens|maximum context/i, () => ['This chat is too long for the model', 'End the chat and start a new one with only the part you need.']],
  [/overloaded|\b(502|503|529)\b|service unavailable|temporarily unavailable/i, (n) => [`The AI service behind ${n} is busy`, 'Nothing is wrong on your side. Wait a minute and send it again.']],
  [/model\b.*(not found|not supported|not available|does not exist|unknown|invalid|no access)|(unknown|invalid|unsupported) model|access to (the |this )?model/i, () => ['This model is not available to you', 'Pick another model from the list under the message box.']],
  [/needs setup first|unauthori[sz]ed|authenticat|\bauth\b|not (signed|logged) in|please (sign|log) ?in|(sign|log) ?in (required|again|first)|(invalid|missing|no) api.?key|api.?key (is )?(invalid|missing|not)|token (has )?expired|\b401\b/i, (n, source) => {
    const command = /Run "([^"]+)"/.exec(source)?.[1];
    return [`${n} is not signed in`, `${command ? `Run “${command}”` : `Open ${n}`} in your terminal, sign in, then start the chat again.`];
  }],
  [/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|fetch failed|network|socket hang up|connection error/i, (n) => [`${n} could not reach the internet`, 'Check your connection, VPN or proxy, then try again.']],
  [/npm (err|error)|\bE404\b|\bEACCES\b|npx/i, (n) => [`The add-on for ${n} could not be installed`, 'Check that Node 20 or newer is installed and that npm works in your terminal, then start again.']],
  [/ENOENT|command not found|not recognized as|check that it is installed/i, (n) => [`${n} was not found on this computer`, 'Install it, check that it runs in your terminal, then restart the helper.']],
  [/protocol version/i, (n) => [`${n} and the helper do not understand each other`, `Update ${n}, download the helper again, then restart it.`]],
  [/did not answer in time|timed? ?out/i, (n) => [`${n} took too long to answer`, 'Try again. The first start is slower because it may download an add-on.']],
  [/could not switch/i, (n) => [`${n} did not accept that change`, 'The chat still works as before. Try again, or start a new chat.']],
  [/too large/i, (n) => [`${n} sent more than the helper can handle`, 'Start a new chat and ask for a smaller piece.']],
  [/closed/i, (n) => [`${n} stopped unexpectedly`, 'Start a new chat. If it happens again, run it once in your terminal to see if it works there.']],
  [/could not start/i, (n) => [`${n} could not start`, 'Run it once in your terminal. If it works there, restart the helper and try again.']],
];

/** Ends that are somebody's choice, not a problem. */
const NORMAL_END = /not approved|^chat ended|helper stopped/i;

export const isFailure = ({ type, text }) => type === 'error' || (type === 'end' && !NORMAL_END.test(text ?? ''));

/** Only lines that report an error. Harnesses also print debug text, with words like "timeout" that mean nothing here. */
const errorLines = (log) => log.split('\n').filter((l) => /^\W*(\w*error|fatal|npm err\w*)\b/i.test(l)).join('\n');

/** `detail` is what the harness printed before it stopped, when the helper sent it. */
export function explainHarness({ text = '', detail = '' }, name = 'Your harness') {
  // The reported message is a better clue than the log, which can mention older problems.
  const generic = /closed|could not start a chat: (internal error)?$/i.test(text);
  const find = (source) => source && HARNESS.find(([pattern]) => pattern.test(source));
  const rule = (generic && find(errorLines(detail))) || find(text) || find(errorLines(detail));
  const [title, next] = rule ? rule[1](name, text) : [`${name} ran into a problem`, 'Send your message again. If it keeps failing, end the chat and start a new one.'];
  return { title, next, technical: [text, detail].filter(Boolean).join('\n\n') };
}

/** A read-only chat turned something down. Say how to allow it. */
export function explainNote(text = '') {
  const blocked = /^Refused: ([^]*) \(read-only\)$/.exec(text)?.[1];
  return blocked ? `Blocked: ${blocked}. This chat is read-only. Choose “Allow edits” if you want it to make changes.` : text;
}

const ENDED = {
  cancelled: 'Stopped.',
  refusal: 'The model declined this request. Try wording it differently.',
  max_tokens: 'The answer hit its length limit. Send “continue” to get the rest.',
  max_turn_requests: 'It reached its step limit for one message. Send “continue” to let it go on.',
};
export const explainEnding = (reason) => ENDED[reason] ?? 'It stopped before it finished. Send “continue” to let it go on.';

/** The helper's test status, such as "Failed · exit 7". */
export function explainTestRun(status) {
  if (status === 'Failed · exit 127') return 'The test command was not found. Check it, then restart the helper';
  if (status.startsWith('Failed')) return 'Tests failed. Open the output to see which one';
  if (/ENOENT/.test(status)) return 'The test command was not found. Check it, then restart the helper';
  if (status.startsWith('Could not start')) return 'The tests could not start. Check the test command in your terminal';
  return status;
}

/** For a request to OpenTriage that failed without a message of its own. */
export function explainRequest(err) {
  const status = err?.response?.status;
  if (status === 401) return 'You are signed out. Sign in again.';
  if (status === 403) return "You don't have access to this.";
  if (status === 404) return 'This was not found. It may have been moved or deleted.';
  if (status === 429) return 'Too many requests at once. Wait a minute, then try again.';
  if (status >= 500) return 'Something went wrong on our side. Try again in a minute.';
  if (status) return "That didn't work. Check what you entered and try again.";
  if (err?.code === 'ECONNABORTED' || /timeout/i.test(err?.message ?? '')) return 'This took too long. Try again.';
  if (err?.code === 'ERR_NETWORK' || /network/i.test(err?.message ?? '')) return "Can't reach OpenTriage. Check your internet connection, then try again.";
  return 'Something went wrong. Try again.';
}
