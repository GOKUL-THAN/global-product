// Every namespace is listed here. Values are machine-made until a person has reviewed them (see each file's _meta).
import n0 from './shell.json';
import n1 from './crm.json';
import n2 from './books.json';
import n3 from './sales.json';
import n4 from './inventory.json';
import n5 from './people.json';
import n6 from './hr.json';
import n7 from './work.json';
import n8 from './comms.json';
import n9 from './admin.json';

const all = Object.assign({}, n0, n1, n2, n3, n4, n5, n6, n7, n8, n9) as Record<string, unknown>;
delete all._meta;
export default all as Record<string, string | Record<string, string>>;
