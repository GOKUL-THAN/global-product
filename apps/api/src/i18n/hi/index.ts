// Every namespace is listed here. Values are machine-made until a person has reviewed them (see each file's _meta).
import n0 from './api-a.json';
import n1 from './api-b.json';
import n2 from './messages.json';

const all = Object.assign({}, n0, n1, n2) as Record<string, unknown>;
delete all._meta;
export default all as Record<string, string | Record<string, string>>;
