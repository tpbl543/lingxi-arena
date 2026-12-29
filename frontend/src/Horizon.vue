<script setup lang="ts">
// Fixed layers share a vanishing point under the rooftop. No per-frame layout.
function skyline(step: number, base: number, slope: number) {
  return Array.from({ length: Math.ceil(1600 / step) }, (_, i) => ({
    x: i * step,
    y: Math.round(base - step * 2.4 * Math.sin(i * 37) ** 2 - Math.min(320, Math.abs(i * step - 490) * slope)),
    width: step + ((i * 11) % step),
  }));
}
const distant = skyline(19, 594, .38);
const near = skyline(43, 727, .51);
</script>
<template>
  <svg class="horizon" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <defs>
      <linearGradient id="dusk" x2="0" y2="1">
        <stop stop-color="#131341"/><stop offset=".23" stop-color="#5240a2"/>
        <stop offset=".43" stop-color="#ce5891"/><stop offset=".6" stop-color="#ffa579"/>
        <stop offset=".73" stop-color="#ffc28c"/><stop offset="1" stop-color="#433483"/>
      </linearGradient>
      <radialGradient id="afterlight">
        <stop stop-color="#ffefab"/><stop offset=".38" stop-color="#ffad6b" stop-opacity=".88"/>
        <stop offset=".74" stop-color="#ff5779" stop-opacity=".32"/><stop offset="1" stop-color="#ff6493" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="moon" x2="0" y2="1">
        <stop stop-color="#fffce4"/><stop offset=".6" stop-color="#ffe8a3"/><stop offset="1" stop-color="#ff9070"/>
      </linearGradient>
      <linearGradient id="veil">
        <stop stop-color="#0c103a" stop-opacity=".4"/><stop offset=".2" stop-color="#110d33" stop-opacity="0"/>
        <stop offset=".42" stop-color="#110d33" stop-opacity="0"/><stop offset=".63" stop-color="#161335" stop-opacity=".81"/>
        <stop offset=".9" stop-color="#090c23" stop-opacity=".97"/><stop offset="1" stop-color="#080b20"/>
      </linearGradient>
      <linearGradient id="glass" x2="0" y2="1"><stop stop-color="#392966"/><stop offset="1" stop-color="#121435"/></linearGradient>
      <pattern id="lights" width="33" height="52" patternUnits="userSpaceOnUse">
        <path fill="#908fff" d="M1 2h3v5H1zM8 2h3v5H8zM15 2h3v5h-3zM1 12h3v5H1zM22 32h3v5h-3z" />
        <path fill="#ffb982" d="M8 32h3v5H8zM15 32h3v5h-3zM1 42h3v5H1z"/>
      </pattern>
      <pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.35" fill="#bab1ff"/></pattern>
      <path id="spark" d="M0-10 1-1 9 0 1 1 0 10-1 1-9 0-1-1Z"/>
    </defs>
    <path fill="url(#dusk)" d="M0 0h1600v900H0z"/>
    <ellipse cx="492" cy="432" rx="590" ry="485" fill="url(#afterlight)"/>
    <g fill="#fff3e2">
      <circle v-for="n in 150" :key="n" :cx="(n*163)%1280" :cy="(n*n*47)%350" :r="0.55+(n%5)/4" :opacity=".28+(n%6)*.11"/>
      <use href="#spark" x="272" y="135"/><use href="#spark" x="739" y="84"/>
      <path d="M603 141 897 0 610 141 574 154ZM361 104 539 0 370 102 344 113ZM890 235 1159 65 904 233 864 249Z"/>
    </g>
    <g transform="translate(500 408)" stroke="#fff1d4" stroke-width="1">
      <circle r="328" opacity=".21"/><circle r="289" opacity=".5"/>
      <circle r="269" stroke-width="3" opacity=".44" stroke-dasharray="1 17"/>
      <circle r="235" fill="url(#moon)" stroke-width="10" stroke-opacity=".12"/>
      <ellipse rx="675" ry="128" transform="rotate(-17)" opacity=".62"/>
      <ellipse rx="668" ry="123" transform="rotate(-17)" opacity=".25"/>
      <circle cx="288" cy="-28" r="3" fill="#fff"/><circle cx="-251" cy="-49" r="4" fill="#fff"/>
    </g>
    <path fill="#4a367e" opacity=".78" d="M0 160 160 224 106 218 311 302 120 255 169 279 0 246ZM0 86 65 123 43 122 173 193 0 127ZM1215 78 870 268 912 263 702 350 914 290 842 334 1270 243Z"/>
    <path fill="#f98294" d="M0 277 160 310 197 326 272 331 242 337 382 375 100 330 0 332ZM1000 286 790 325 744 345 682 349 710 352 589 384 864 341Z"/>
    <path fill="#ffb79b" d="M21 309 277 344 252 344 404 381 256 358ZM930 315 610 385 701 354 688 353Z"/>
    <path fill="#ffd6a5" d="M601 312 756 288 727 299 827 284 697 311 705 304ZM0 400 174 407 142 411 409 426 0 421ZM612 447 904 422 991 437Z"/>
    <g fill="#8e4978" opacity=".63">
      <path v-for="b in distant" :key="b.x" :d="'M'+b.x+' '+b.y+'v-12h7v-16h1v16h6v12h'+b.width+'v340h-'+(14+b.width)+'z'"/>
    </g>
    <g fill="#51336b">
      <path d="M185 676V357l18-17 3-89 4 86 21 20v270ZM737 623V381l50-49v281ZM808 553V325h13v-54l14-22 4-112 4 112 14 22v54h13v240Z"/>
      <path stroke="#ffac76" stroke-width="3" d="M230 375v86m507-79 6-6v120M824 273h30m-30 9h30M812 325v86"/>
      <path stroke="#ff7265" stroke-width="4" d="M839 138v1M207 251v1"/>
    </g>
    <g v-for="(b,i) in near" :key="b.x" :transform="'translate('+b.x+' '+b.y+')'">
      <path fill="url(#glass)" :d="'M0 0h'+b.width+'v455H0z'"/>
      <path fill="#271d4b" d="M9 0v-13h16V0h4v-42h2V0z"/>
      <rect :width="b.width-8" height="328" x="4" y="8" fill="url(#lights)" :opacity=".26+(i%4)*.15"/>
      <path stroke="#ff988a" stroke-width="2" :d="'M0 0h'+b.width"/>
      <path v-if="i%3===0" stroke="#ffe79b" stroke-width="2" d="M8 0v78m6-60v60"/>
    </g>
    <path fill="#141438" d="M0 244 85 269v38h20v119h25v249h61v-90h53v284H0ZM919 555V390l88-41 18 113h88v353H866V555Z"/>
    <path fill="url(#lights)" d="M10 289h58v302H10zM87 463h25v145H87zM149 717h70v78h-70ZM949 428h45v212h-45Z"/>
    <path fill="#d7578f" d="M84 269h4v151h-4zm41 157h4v100h-4zM211 585h29v3h-29Z"/>
    <path stroke="#171431" stroke-width="4" d="M0 316Q88 523 308 649M0 401Q91 558 304 640M0 327Q77 542 302 650M909 679q162-94 307-131"/>
    <path fill="#10112b" d="M0 775 237 728 363 691 689 691 951 762 1600 767V900H0Z"/>
    <path fill="#553477" d="M0 779 363 691 689 691 935 759 700 729 632 750 419 734 356 765 207 750Z"/>
    <path fill="#b85b90" d="M105 754 363 691 688 691 781 717 653 703 607 709 382 703 320 725 249 731Z"/>
    <path fill="#ffaf76" d="M242 722 363 691 687 691 735 705 663 697 360 696Z"/>
    <path fill="#191634" d="M195 742 390 708 487 714 490 705 642 712 606 716 822 753 473 729 352 740Z"/>
    <path fill="#0d0c22" d="M488 682 582 688 777 775 586 739 494 765 336 856 436 735Z"/>
    <g transform="translate(505 694) scale(-1.24 1.24) translate(-1110 -711)">
    <!-- Rooftop lookout -->
    <g fill="#101027">
      <path
        d="M1084 441l-8-20 4-13-11-9 14-2-11-13 19 3 8-19 4 9 23-12-5 11 18-3-6 12 15 5-10 7 7 16-8-2-8 30 19 13 24 54 13 47-6 24-11 6-4-19-22-49 2 43 31 68-30-6 9 60 19 38 13 5 2 9h-47l-8-29-15-36-20-63-9 51-20 60 1 14h-48l4-9 17-8 14-68 1-52-41 21 36-73 6-44-26 59-1 22-12-6-4-23 26-94z"
      />
      <path
        fill="#383064"
        d="M1042 500l12-39 33-13 25 33 21-29 18 12-19 3-22 30-34-27zm27 5-3 49 40-5-31-7zm18 86-19 63-19 54 9-55 2-50zm63 39-3 39 15 42-23-40z"
      />
      <path
        fill="#ffae79"
        d="M1072 386l19 1 8-19-4 22-10 2 2 16zm5 60-26 14-21 58 26-53zm61-1 14 9 26 76-28-71z"
      />
      <path
        fill="#ff493e"
        d="M1070 428l36 7 32-9-2 7c89 9 105-76 221-44l-35 2 53 19c-96-26-147 69-243 37l-21 14-36-17z"
      />
      <path fill="#ff9464" d="M1070 428l36 7 32-9-34 17zm80 7c84-3 93-68 207-46-103-10-123 53-207 46z" />
      <path fill="#c2284c" d="M1132 447q90 1 137-31-75 57-137 31z" />
    </g>
    </g>
    <path fill="url(#veil)" d="M0 0h1600v900H0Z"/>
    <path fill="url(#dots)" opacity=".065" d="M1200 0h400v534l-270 67 99-185-301 28 152-282-238 80Z"/>
    <g fill="#ffe390">
      <path v-for="n in 38" :key="n" :transform="'translate('+((n*233)%940)+' '+(315+((n*n*41)%440))+') scale(' + (.23+n%6/8) + ')'" d="m0 0 8-5-3 4-7 4Z"/>
    </g>
  </svg>
</template>
