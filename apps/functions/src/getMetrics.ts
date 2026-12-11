// import { Logging } from "@google-cloud/logging";
// import { onRequest } from "firebase-functions/https";
// import { writeFileSync } from "node:fs";

// export const getMetrics = onRequest(
//   {
//     invoker: "public",
//   },
//   async (req, res) => {
//     console.log("lol4");
//     try {
//       const logging = new Logging({ projectId: "simangiftregistry" });

//       const [entries] = await logging.getEntries({
//         filter: `
//     logName="projects/simangiftregistry/logs/cloudaudit.googleapis.com%2Fdata_access"
//     protoPayload.serviceName="firestore.googleapis.com"
//     protoPayload.methodName="google.firestore.v1.Firestore.RunQuery"
//     timestamp>="2026-11-30T00:00:00Z"
//   `,
//         orderBy: "timestamp desc",
//         pageSize: 100,
//       });

//       for (const e of entries) {
//         const p = e.metadata.protoPayload; // o e.data, según cómo lo devuelva la librería
//         console.log(
//           e.metadata.timestamp,
//           p?.methodName,
//           p?.status,
//           p?.requestMetadata?.callerIp,
//         );
//       }

//       // writeFileSync("./hola.json", JSON.stringify(results, null, 2));
//     } catch (error) {
//       console.log(error);
//       res.status(200).send("algo salió mal");
//       logger
//     }
//     res.status(200).send("holam");
//   },
// );
