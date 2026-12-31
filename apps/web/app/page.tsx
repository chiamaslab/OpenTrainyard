import type { Metadata } from "next";
import TrainyardGame from "./TrainyardGame";

export const metadata: Metadata = {
  title: {
    absolute: "OpenTrainyard",
  },
  description:
    "Choose a clean-room railway puzzle, lay tracks, and dispatch every train.",
};

export default function Home() {
  return <TrainyardGame />;
}
