/**
 * Firebase onRequest function to serve a public artifact's or source's content.
 */
import { onRequest } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getStorageInstance } from "../utils/firebaseAdmin";
import he from "he";
import path from "path";



// Helper function to return an HTML error page
function sendError(res: any, statusCode: number, message: string) {
  res.status(statusCode).send(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Error</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;600&display=swap" rel="stylesheet">
        <style>
          body {
            font-family: 'Poppins', sans-serif;
            color: #fff;
            text-align: center;
            padding: 40px;
            margin: 0;
            height: 100vh;
            overflow: hidden;
            background: #1a1a2e;
            background: linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #e94560);
            background-size: 400% 400%;
            animation: gradientBG 15s ease infinite;
            display: flex;
            align-items: center;
            justify-content: center;
            position: relative;
          }

          @keyframes gradientBG {
            0% { background-position: 0% 50%; }
            50% { background-position: 100% 50%; }
            100% { background-position: 0% 50%; }
          }

          .error-container {
            background: rgba(255, 255, 255, 0.1);
            border-radius: 16px;
            box-shadow: 0 4px 30px rgba(0, 0, 0, 0.1);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            border: 1px solid rgba(255, 255, 255, 0.2);
            padding: 40px 50px;
            max-width: 600px;
            z-index: 1;
          }

          h1 {
            font-size: 3rem;
            font-weight: 600;
            margin-bottom: 10px;
          }

          p {
            font-size: 1.2rem;
            font-weight: 300;
          }
        </style>
      </head>
      <body>
        <div class="error-container">
          <h1>${statusCode} - Error</h1>
          <p>${message}</p>
        </div>
      </body>
    </html>
  `);
}

// Helper function to get language from filename
const getLanguageFromFileName = (fileName: string): string => {
  const extension = path.extname(fileName).toLowerCase().substring(1);
  const langMap: { [key: string]: string } = {
    js: "javascript",
    ts: "typescript",
    py: "python",
    rb: "ruby",
    java: "java",
    c: "c",
    cpp: "cpp",
    cs: "csharp",
    php: "php",
    swift: "swift",
    kt: "kotlin",
    rs: "rust",
    sql: "sql",
    sh: "bash",
    json: "json",
    yml: "yaml",
    yaml: "yaml",
    md: "markdown",
    html: "xml", // highlight.js uses 'xml' for html
    css: "css",
  };
  return langMap[extension] || "plaintext";
};

const createBrandedContainer = (
  title: string,
  content: string,
  headContent = "",
): string => {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${he.encode(title)}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;600&family=JetBrains+Mono&display=swap" rel="stylesheet">
        <script src="https://cdn.tailwindcss.com"></script>
        <style>
          body { font-family: 'Poppins', sans-serif; background-color: hsl(222.2 84% 4.9%); color: hsl(210 40% 98%); }
          .prose { color: hsl(210 40% 98%); }
          .prose h1, .prose h2, .prose h3, .prose h4, .prose strong { color: hsl(210 40% 98%); }
          .prose a { color: hsl(217.2 91.2% 59.8%); }
          .prose code { color: hsl(210 40% 98%); }
          .prose pre { background-color: hsl(222.2 84% 4.9%); border: 1px solid hsl(217.2 32.6% 17.5%); }
        </style>
        ${headContent}
      </head>
      <body class="antialiased">
        <div class="container mx-auto px-4 sm:px-6 lg:px-8 pt-12">
          <main>
            ${content}
          </main>
        </div>
        <div class="fixed bottom-4 right-4 text-xs text-gray-500">
          <a href="https://knowcap.ai" target="_blank" class="hover:text-gray-400 transition-colors">Powered by knowcap.ai</a>
        </div>
      </body>
    </html>
  `;
};

const createTextView = (
  title: string,
  content: string,
  language: string,
): string => {
  const mainContent = `
    <div class="prose prose-invert max-w-none">
      <h1 class="text-3xl font-bold mb-4">${he.encode(title)}</h1>
      <pre><code class="language-${language}">${he.encode(content)}</code></pre>
    </div>
  `;
  const headContent = `
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/atom-one-dark.min.css">
    <script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js"></script>
    <script>
      document.addEventListener('DOMContentLoaded', (event) => {
        hljs.highlightAll();
      });
    </script>
  `;
  return createBrandedContainer(title, mainContent, headContent);
};

const createYouTubeView = (title: string, url: string): string => {
  const videoId = new URL(url).searchParams.get("v");
  const mainContent = `
    <div class="prose prose-invert max-w-none">
      <h1 class="text-3xl font-bold mb-4">${he.encode(title)}</h1>
      <div class="aspect-w-16 aspect-h-9">
        <iframe src="https://www.youtube.com/embed/${videoId}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
      </div>
    </div>
  `;
  return createBrandedContainer(title, mainContent);
};

const createMediaView = (
  title: string,
  mediaUrl: string,
  mediaType: "audio" | "video",
  transcription: any[],
): string => {
  const mainContent = `
    <div class="flex flex-col lg:flex-row w-full h-[80vh] gap-4">
      <div class="lg:w-3/4 w-full h-full flex flex-col">
        <h1 class="text-2xl lg:text-3xl font-bold mb-4 truncate">${he.encode(title)}</h1>
        <div class="flex-grow w-full h-full bg-black rounded-lg shadow-lg">
          <${mediaType} id="media-player" src="${mediaUrl}" controls class="w-full h-full rounded-lg"></${mediaType}>
        </div>
      </div>
      <div id="transcription-container" class="lg:w-1/4 w-full h-full space-y-2 overflow-y-auto p-2 bg-gray-900/50 rounded-lg">
        ${
    transcription
      .map(
        (t) => `
              <div class="p-3 rounded-lg bg-gray-800/50 cursor-pointer transition-colors hover:bg-gray-700/50" data-timestamp="${t.timestamp_seconds}">
                <p class="font-mono text-xs text-gray-400">${t.timestamp}</p>
                <p class="text-base">${t.content}</p>
              </div>
            `,
      )
      .join("")
  }
      </div>
    </div>
  `;
  const headContent = `
    <script>
      document.addEventListener('DOMContentLoaded', () => {
        const player = document.getElementById('media-player');
        if (!player) return;
        const transcriptionContainer = document.getElementById('transcription-container');
        const transcripts = Array.from(transcriptionContainer.children);

        transcriptionContainer.addEventListener('click', (event) => {
            const transcriptElement = event.target.closest('[data-timestamp]');
            if (transcriptElement) {
                const timestamp = parseFloat(transcriptElement.dataset.timestamp);
                if (!isNaN(timestamp)) {
                    player.currentTime = timestamp;
                }
            }
        });

        player.addEventListener('timeupdate', () => {
          const currentTime = player.currentTime;
          let activeTranscript = null;

          for (const transcript of transcripts) {
            const timestamp = parseFloat(transcript.dataset.timestamp);
            const nextTranscript = transcript.nextElementSibling;
            const nextTimestamp = nextTranscript ? parseFloat(nextTranscript.dataset.timestamp) : player.duration;

            if (currentTime >= timestamp && (currentTime < nextTimestamp || !nextTimestamp) ) {
              transcript.classList.add('bg-blue-500/20', 'border', 'border-blue-500');
              activeTranscript = transcript;
            } else {
              transcript.classList.remove('bg-blue-500/20', 'border', 'border-blue-500');
            }
          }

          if (activeTranscript && transcriptionContainer.contains(activeTranscript)) {
            const containerRect = transcriptionContainer.getBoundingClientRect();
            const activeRect = activeTranscript.getBoundingClientRect();

            // Check if the active transcript is not fully visible
            if (activeRect.top < containerRect.top || activeRect.bottom > containerRect.bottom) {
                // Scroll the container, not the window
                transcriptionContainer.scrollTop = activeTranscript.offsetTop - (transcriptionContainer.offsetHeight / 2) + (activeTranscript.offsetHeight / 2);
            }
          }
        });
      });
    </script>
  `;
  return createBrandedContainer(title, mainContent, headContent);
};

const createPdfView = (title: string, pdfUrl: string): string => {
  const mainContent = `
    <div class="w-full h-screen">
      <iframe src="${pdfUrl}" class="w-full h-full" frameborder="0"></iframe>
    </div>
  `;
  return createBrandedContainer(title, mainContent);
};

const createDownloadView = (
  title: string,
  description: string,
  fileDetails: { name: string; size: number; type: string },
  downloadUrl: string,
): string => {
  const mainContent = `
    <div class="text-center">
      <h1 class="text-4xl font-bold mb-2">${he.encode(title)}</h1>
      <p class="text-xl text-gray-400 mb-8">${he.encode(description)}</p>
      <div class="bg-gray-800/50 rounded-lg p-6 inline-block mb-8">
        <p><strong>File:</strong> ${fileDetails.name}</p>
        <p><strong>Size:</strong> ${
    (fileDetails.size / 1024 / 1024).toFixed(2)
  } MB</p>
        <p><strong>Type:</strong> ${fileDetails.type}</p>
      </div>
      <div>
        <a href="${downloadUrl}" download class="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg text-lg transition-colors">
          Download File
        </a>
      </div>
    </div>
  `;
  return createBrandedContainer(title, mainContent);
};



async function generateSignedUrl(storagePath: string): Promise<string> {
  const bucket = getStorageInstance().bucket();
  const file = bucket.file(storagePath);

  const [exists] = await file.exists();
  if (!exists) {
    throw new Error("File not found");
  }

  const isEmulator = process.env.FUNCTIONS_EMULATOR === "true";

  if (isEmulator) {
    logger.info(
      `Running in emulator mode. Generating data URL for ${storagePath}.`,
    );
    try {
      const [metadata] = await file.getMetadata();
      const [fileBuffer] = await file.download();

      const contentType = metadata.contentType || "application/octet-stream";
      const base64Data = fileBuffer.toString("base64");

      return `data:${contentType};base64,${base64Data}`;
    } catch (error) {
      logger.error(
        `Failed to generate data URL for ${storagePath} in emulator:`,
        error,
      );
      throw new Error(`Emulator failed to create data URL for ${storagePath}.`);
    }
  } else {
    const [url] = await file.getSignedUrl({
      action: "read",
      expires: Date.now() + 15 * 60 * 1000, // 15 minutes
    });
    return url;
  }
}

export const artifact = onRequest(
  { cors: true, minInstances: 1, memory: "1GiB" },
  async (req, res) => {
    const token = req.query.token as string;

    if (!token) {
      logger.warn("Request received without a token.");
      sendError(res, 400, "No access token provided. Please check the URL.");
      return;
    }

    try {
      const db = getFirestore();
      const keysQuery = db
        .collectionGroup("Keys")
        .where("key", "==", token)
        .limit(1);

      const snapshot = await keysQuery.get();

      if (snapshot.empty) {
        logger.warn(`Invalid token received: ${token}`);
        sendError(res, 404, "Content not found or the link is invalid.");
        return;
      }

      const linkDoc = snapshot.docs[0];
      const linkData = linkDoc.data();
      const publicLinkRef = linkDoc.ref;

      await publicLinkRef.update({
        "analytics.clicks": FieldValue.increment(1),
      });

      const { projectId, artifactId, versionId, sourceId, type } = linkData;

      // Check project status
      const projectDoc = await db.collection("Projects").doc(projectId).get();
      if (projectDoc.data()?.status === "deleted") {
        sendError(res, 404, "The project containing this content has been deleted.");
        return;
      }

      if (type === "artifact-public-key") {
        // This logic remains unchanged as per the request.
        if (!projectId || !artifactId) {
          logger.error(
            `Public link ${token} is missing projectId or artifactId.`,
          );
          sendError(res, 500, "The artifact link is corrupted.");
          return;
        }
        const artifactRef = versionId
          ? db.collection("Projects").doc(projectId).collection("Artifacts")
            .doc(artifactId).collection("Versions").doc(versionId)
          : db.collection("Projects").doc(projectId).collection("Artifacts")
            .doc(artifactId);
        const artifactDoc = await artifactRef.get();
        if (!artifactDoc.exists) {
          sendError(
            res,
            404,
            "The requested artifact has been moved or deleted.",
          );
          return;
        }
        const content = artifactDoc.data()?.content || "";
        res.status(200).contentType("text/html").send(content);
        return;
      }

      // Fetch the common source document
      if (!projectId || !sourceId) {
        logger.error(`Link ${token} is missing projectId or sourceId.`);
        sendError(res, 500, "The link is corrupted.");
        return;
      }
      const sourceRef = db.collection("Projects").doc(projectId).collection(
        "Sources",
      ).doc(sourceId);
      const sourceDoc = await sourceRef.get();
      if (!sourceDoc.exists) {
        sendError(res, 404, "The requested source has been moved or deleted.");
        return;
      }
      const sourceData = sourceDoc.data();
      if (!sourceData) {
        sendError(res, 404, "The requested source has no data.");
        return;
      }

      // Differentiate between the two key types for sources
      if (type === "source-public-key") {
        // Handle branded HTML views
        switch (sourceData.type) {
          case "text": {
            const html = createTextView(
              sourceData.title,
              sourceData.content || "",
              "plaintext",
            );
            res.status(200).contentType("text/html").send(html);
            break;
          }
          case "code": {
            let content = sourceData.content;
            if (!content && sourceData.storagePath) {
              const bucket = getStorageInstance().bucket();
              const file = bucket.file(sourceData.storagePath);
              const [fileBuffer] = await file.download();
              content = fileBuffer.toString("utf-8");
            }
            const language = getLanguageFromFileName(sourceData.title || "");
            const html = createTextView(
              sourceData.title,
              content || "",
              language,
            );
            res.status(200).contentType("text/html").send(html);
            break;
          }
          case "youtube": {
            const html = createYouTubeView(sourceData.title, sourceData.url);
            res.status(200).contentType("text/html").send(html);
            break;
          }
          case "meeting":
          case "recording":
          case "video":
          case "audio": {
            let storagePath = sourceData.storagePath;
            if (sourceData.type === "meeting" || sourceData.type === "recording") {
              storagePath = sourceData.video || sourceData.storagePath;
            }

            if (!storagePath) {
              sendError(res, 404, "Source file cannot be found.");
              return;
            }

            const mediaUrl = await generateSignedUrl(storagePath);
            const isAudio =
              sourceData.type === "audio" ||
              (sourceData.type === "recording" &&
                sourceData.media_type === "microphone");
            const mediaType = isAudio ? "audio" : "video";
            
            let transcription = [];
            if (sourceData.version_transcriptions === 2) {
                const transcriptionsSnapshot = await sourceRef.collection("Transcriptions").orderBy("timestamp_seconds").get();
                if (!transcriptionsSnapshot.empty) {
                    transcription = transcriptionsSnapshot.docs.map(doc => doc.data());
                }
            } else {
                transcription = sourceData.transcription || [];
            }

            const html = createMediaView(
              sourceData.title,
              mediaUrl,
              mediaType,
              transcription,
            );
            res.status(200).contentType("text/html").send(html);
            break;
          }
          case "pdf": {
            if (!sourceData.storagePath) {
              sendError(res, 404, "Source file cannot be found.");
              return;
            }
            const pdfUrl = await generateSignedUrl(sourceData.storagePath);
            const html = createPdfView(sourceData.title, pdfUrl);
            res.status(200).contentType("text/html").send(html);
            break;
          }
          case "data":
          default: { // All other types are downloadable
            if (!sourceData.storagePath) {
              sendError(res, 404, "Source file cannot be found.");
              return;
            }
            const downloadUrl = await generateSignedUrl(sourceData.storagePath);
            const bucket = getStorageInstance().bucket();
            const [metadata] = await bucket.file(sourceData.storagePath)
              .getMetadata();
            const html = createDownloadView(
              sourceData.title,
              sourceData.description || "No description available.",
              {
                name: sourceData.title,
                size: parseInt(String(metadata.size || "0"), 10),
                type: sourceData.contentType,
              },
              downloadUrl,
            );
            res.status(200).contentType("text/html").send(html);
            break;
          }
        }
      } else {
        logger.warn(`Token ${token} has unknown type: ${type}`);
        sendError(res, 403, "This link is not valid for sharing.");
      }
    } catch (error) {
      logger.error(`Error retrieving content for token ${token}:`, error);
      sendError(
        res,
        500,
        "An internal error occurred while retrieving the content.",
      );
    }
  }
);
