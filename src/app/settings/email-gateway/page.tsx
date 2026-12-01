"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function LegacyEmailGatewayRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/email-inbox?tab=redaksi");
  }, [router]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 text-slate-500">
      <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      <p className="text-sm font-medium">
        Mengalihkan ke pusat Kotak Masuk Email, Gateway SMTP &amp; Redaksi Surat...
      </p>
    </div>
  );
}
