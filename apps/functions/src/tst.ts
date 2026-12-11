import { readFileSync } from "fs";

const logs = readFileSync(
  "C:/Users/alons/Downloads/downloaded-logs-20261202-121457.json",
  { encoding: "utf8" },
);

const parsed = JSON.parse(logs) as any[];

const map = new Map<string, any[]>();
const byClient = new Map<string, any[]>();

parsed.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

const first = new Date(parsed.at(0).timestamp);
const last = new Date(parsed.at(-1).timestamp);

console.log((last.getTime() - first.getTime()) / 60_000);

parsed.forEach((l) => {
  const email = l.protoPayload?.requestMetadata.callerIp;

  if (email) {
    if (!map.has(email)) {
      map.set(email, []);
    }

    map.set(email, [...(map.get(email) || []), l]);
  }

  const client = l.protoPayload.requestMetadata.callerSuppliedUserAgent;

  if (client) {
    if (!byClient.has(client)) {
      byClient.set(client, []);
    }

    byClient.set(client, [...(byClient.get(client) || []), l]);
  }
});

let clientsCount = 0;

const arr: Record<string, number>[] = [];
map.forEach((val, k) => {
  arr.push({ [k]: val.length });
  clientsCount += val.length;
});

byClient.forEach((val, k) => {
  console.log(k, ": ", val.length, "/n");
});

arr.sort((a, b) => Object.values(b) - Object.values(a));

console.log(arr);

const totalClients = map.keys().toArray().length;
console.log(totalClients);
console.log(byClient.keys().toArray().length);
console.log(clientsCount / totalClients);
