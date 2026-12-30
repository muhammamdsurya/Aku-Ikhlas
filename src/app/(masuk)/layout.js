import Image from 'next/image'

export default function AuthLayout({ children }) {
  return (
    <div className="pattern grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[1fr_520px] lg:grid-rows-1">
      <div className="grid content-center justify-items-center gap-5 px-6 pt-[max(3rem,env(safe-area-inset-top))] pb-10 text-center text-white">
        <Image src="/logo.png" alt="Al-Ikhlas Tamansari Persada Bogor" width={176} height={176} priority className="size-32 rounded-kartu shadow-2xl lg:size-44" />
        <p className="text-2xl font-semibold tracking-tight lg:text-4xl">Keuangan Al-Ikhlas</p>
      </div>
      <main className="enter rounded-t-kartu bg-white px-5 pt-8 pb-10 lg:grid lg:content-center lg:rounded-none lg:px-14">
        <div className="mx-auto grid w-full max-w-sm gap-6">{children}</div>
      </main>
    </div>
  )
}
