import { Suspense } from "react";
import Link from "next/link";
import { getRuby, getT } from "@/i18n/server";
import Tools from "@/components/Tools";
import Slide from "@/components/Slide";

export default function ToolsPage() {
  return (
    <Slide>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-6 pb-20 text-sm">
        <Suspense fallback={null}>
          <Back />
        </Suspense>
        <Tools />
      </main>
    </Slide>
  );
}

// Aquí se llega con un enlace del pie, no desde la navegación: hace falta una salida a la vista
async function Back() {
  const [t, r] = await Promise.all([getT(), getRuby()]);
  return (
    <Link href="/" transitionTypes={["nav-back"]} className="mb-6 w-fit text-neutral-500 hover:text-white">
      {r(t.tools.back)}
    </Link>
  );
}
