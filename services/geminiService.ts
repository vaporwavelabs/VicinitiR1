
import { GoogleGenAI } from "@google/genai";
import type { AreaScanResult } from '../types';

if (!process.env.API_KEY) {
  console.warn("API_KEY environment variable not set. Gemini API calls will fail.");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

export const scanArea = async (
  query: string,
  location: { lat: number; lng: number }
): Promise<AreaScanResult[]> => {
  try {
    const fullQuery = `${query} near latitude ${location.lat}, longitude ${location.lng}. Provide a list of interesting places with a short description for each.`;
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: fullQuery,
      config: {
        tools: [{ googleSearch: {} }, { googleMaps: {} }],
      },
      toolConfig: {
        retrievalConfig: {
          latLng: {
            latitude: location.lat,
            longitude: location.lng
          }
        }
      }
    });

    const text = response.text;
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];

    // Basic parsing of markdown-like text response
    const results = text.split('\n\n').map(block => {
      const lines = block.split('\n');
      const titleLine = lines.find(line => line.startsWith('**') && line.endsWith('**'));
      const title = titleLine ? titleLine.replace(/\*\*/g, '').trim() : 'Unknown Place';
      const description = lines.filter(line => !line.startsWith('**')).join(' ').trim();
      
      return {
        title,
        description,
        sources: []
      };
    });

    // Attach sources
    groundingChunks.forEach((chunk, index) => {
      const sourceInfo = chunk.maps || chunk.web;
      if (sourceInfo && results[index]) {
        results[index].sources.push({ title: sourceInfo.title, uri: sourceInfo.uri });
      }
    });

    return results.filter(r => r.description);
  } catch (error) {
    console.error("Error scanning area with Gemini:", error);
    throw new Error("Failed to scan area. Please check your API key and network connection.");
  }
};
