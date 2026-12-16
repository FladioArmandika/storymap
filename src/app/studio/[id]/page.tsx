"use client";
import { useStudio } from "@/components/studio/ProjectContext";

export default function Overview() {
  const { project } = useStudio();
  return <div className="page"><h1>{project.title}</h1></div>;
}
