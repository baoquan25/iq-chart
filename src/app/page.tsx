import VelaChart from "@/components/chart/VelaChart";

export default function Home() {
  return (
    <main className="flex h-screen w-screen flex-col overflow-hidden bg-[#151619]">
      <div className="min-h-0 flex-1">
        <VelaChart />
      </div>
    </main>
  );
}
