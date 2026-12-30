<script setup lang="ts">
import type { Mode } from '../../shared/protocol';
defineProps<{mode: Mode}>();
</script>
<template>
  <svg class="modeArt" viewBox="0 0 400 300" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
    <defs>
      <pattern :id="'lit-'+mode" width="16" height="22" patternUnits="userSpaceOnUse">
        <path d="M2 2h2v6H2zm7 0h2v6H9zm0 13h2v4H9z" fill="var(--shine)"/>
      </pattern>
    </defs>
    <circle cx="207" cy="141" r="111" fill="var(--light)" opacity=".35"/>
    <g stroke="var(--light)" stroke-width="1" opacity=".55">
      <circle cx="207" cy="141" r="119"/>
      <circle cx="207" cy="141" r="130" stroke-width="3" stroke-dasharray="1 13"/>
    </g>
    <g fill="var(--light)">
      <path opacity=".6" d="M262 64 428-8 315 57 323 47ZM30 192l75-25-25 13-110 37ZM109 86 256 8 137 77l23-17Z"/>
      <path v-for="n in 25" :key="n" d="M0 0 7-4 1 2Z" :transform="'translate('+(n*121%400)+' '+(n*213%233)+')'"/>
    </g>
    <g v-if="mode==='dispatch'" stroke-linejoin="round">
      <ellipse cx="228" cy="224" rx="132" ry="34" fill="var(--deep)" stroke="var(--light)" stroke-width="9"/>
      <ellipse cx="228" cy="224" rx="105" ry="23" fill="none" stroke="#ecff85" stroke-width="4" stroke-dasharray="26 12"/>
      <g transform="rotate(12 225 135)" stroke="var(--deep)" stroke-width="6">
        <path d="M130 77 230 35 333 76 230 124Z" fill="#fff0b0"/>
        <path d="M130 77V183L230 232V124Z" fill="#ffbc54"/>
        <path d="M230 124 333 76V183L230 232Z" fill="#e5793f"/>
        <path d="M169 60 272 105V146L293 136V94L191 51Z" fill="#fffce6" stroke-width="3"/>
        <path d="M147 122 211 151V198L147 169Z" fill="white" stroke-width="3"/>
        <path d="M158 139 199 157M158 150 184 162" stroke-width="5"/>
      </g>
      <path d="M93 90 42 144 93 196V166Q145 161 164 203Q157 121 93 120Z" fill="#eeff66" stroke="var(--deep)" stroke-width="6"/>
    </g>
    <g v-else-if="mode==='city'">
      <path fill="var(--light)" d="M-30 136 98 115l-6 5 133-16L39 142ZM248 94l162-55 9 29-34 7-10-5Z"/>
      <g v-for="n in 18" :key="n" :transform="'translate('+(n*26-58)+' '+(129+Math.sin(n*27)*39)+')'">
        <path d="M0 145V24l5-3V0h23v10l7 6v124Z" fill="var(--deep)" opacity=".6"/>
        <rect width="24" height="70" x="4" y="7" fill="url(#lit-city)" opacity=".6"/>
      </g>
      <g v-for="(x,i) in [82,240]" :key="x" :transform="'translate('+x+' '+(i?0:36)+') scale('+(i?1:.8)+')'">
        <path fill="var(--deep)" d="M32 23h4v18h11v22h15v46h8v110H-4V83H4V59h10V41h18Z"/>
        <path fill="var(--light)" d="M32 23h2v22H13l6-5h13ZM4 59h36l-9 6H4ZM0 82h37l-5 6H0ZM4 91h8v97H4ZM22 90h3v69h-3Z"/>
        <path fill="var(--mid)" d="M40 68 61 64v39l-4 7v76H38ZM14 44h23v9H14Z"/>
        <path fill="var(--shine)" d="m34 16 2 4-2 4-2-4ZM8 72h19v4H8zM45 79h4v16h-4Z"/>
        <path fill="var(--ink)" d="M-5 114h37l-5 10H-5zM0 144h36l8 39H0Z"/>
      </g>
      <path stroke="var(--deep)" stroke-width="2.5" d="M-12 180Q60 167 110 99q48 129 161-34 36 66 175 48"/>
      <path v-for="i in 10" :key="i" stroke="var(--deep)" stroke-width="1.2" :d="'M'+(112+i*14)+' '+(105+Math.sin(i*.299)*60-i*2.6)+'V193'"/>
      <path fill="var(--deep)" d="M-20 207 437 149v100H-20Z"/>
      <path fill="var(--light)" d="M-28 208 418 145v8L-15 210ZM141 231l327-65-33 19Z"/>
      <path fill="var(--ink)" d="M-14 220 438 154v9L-9 240ZM-10 259l441-94v164H-30Z"/>
    </g>
    <g v-else-if="mode==='freight'" transform="rotate(-14 200 135)">
      <path fill="var(--light)" d="M-90 47h265l-50 9 21 7-87 8 78 7-52 8Zm69 86h237L-86 155l109-10ZM23 186h248L-65 223Z"/>
      <path fill="var(--deep)" d="M294 86h51l-12 5 138 3-120 12zm-337 79 168-18-35 7h98l-84 11Zm47 13 201 6-81 16H-56Z"/>
      <path fill="var(--ink)" d="M103 82 243 28l97 48-7 113-125 58-102-53Z"/>
      <path fill="var(--shine)" d="m110 83 132-50 88 43-120 52Z"/>
      <path fill="var(--mid)" d="m113 91 93 44v102l-94-49Z"/>
      <path fill="var(--deep)" d="m213 135 120-51-6 100-115 53Z"/>
      <path fill="var(--light)" d="m122 105 70 33-42-8 19 12-38-17ZM112 188l95 43v6l-95-47ZM215 135l118-51-1 7-117 50Z"/>
      <path fill="var(--ink)" d="m144 70 18-8 94 47 5 30-16 7-4-32Zm62-24 15-6 90 45-3 34-16 6 1-33Z"/>
      <path fill="var(--shine)" d="M291 125 244 166l26-7-17 43 54-60-29 8Z"/>
      <path fill="var(--light)" d="M111 118 0 109l100 15-75 6 123 1Zm-10 48-136 13 121-2 59-13-11 6 59-11Z"/>
    </g>
    <g v-else-if="mode==='tower'" transform="rotate(9 200 146)">
      <path fill="var(--ink)" d="m111 266 30-64V97L94 39l81 25 29-58 25 56 87-30-53 68v99l27 62Z"/>
      <path fill="var(--mid)" d="m141 233 20-138 38 32v87Zm69-106 31-32 14 124-45-10Z"/>
      <path fill="var(--light)" d="M101 44 204 79l104-41-56 62-47 32-50-30Z"/>
      <path fill="var(--deep)" d="m144 69 60 18 58-22-57 57Z"/>
      <path fill="white" d="m204 68 12 21-12 23-14-23ZM155 123l9-8-4 91-17 13Z"/>
      <path fill="var(--ink)" d="m122 147 82 34 69-37-16 34-55 24-64-25Z"/>
    </g>
    <g v-else-if="mode==='bomb'" transform="rotate(15 200 130)">
      <path fill="var(--light)" d="M170 130 67 57l67 73-108 9 121 23-82 56 120-34 147 25-50-62 86-80-102 35 15-91Z"/>
      <path stroke="var(--ink)" stroke-width="13" d="M203 82Q183 8 254 33l30 4"/>
      <path fill="#fff5b7" d="m286 19 18-25-1 28 33-6-26 22 25 18-41-9-13 20 1-20-37-22 33 4-10-25Z"/>
      <path fill="var(--ink)" d="M162 60h76v44h-76Z"/>
      <circle cx="200" cy="155" r="89" fill="var(--ink)"/>
      <path fill="var(--mid)" d="M125 153a76 76 0 0 1 132-50q-87-22-132 50Z"/>
      <path fill="var(--shine)" d="M193 107h25l-8 56h-15zm0 69h18v17h-18Z"/>
    </g>
    <g v-else-if="mode==='duel'" stroke="var(--ink)" stroke-width="7">
      <g v-for="flip in [false,true]" :key="+flip" :transform="flip?'translate(400 0) scale(-1 1)':undefined">
        <path fill="var(--light)" d="m84 16 54 15 136 137-30 31L98 60Z"/>
        <path fill="var(--mid)" stroke="none" d="M98 33 256 182l-12 12L102 59Z"/>
        <path fill="var(--shine)" d="m215 215 77-80 19 15-33 31 46 43-21 22-46-45-27 28Z"/>
      </g>
    </g>
    <g v-else-if="mode==='spy'">
      <path fill="var(--ink)" d="m67 266 38-37-24-46 57 6-17-57h153l-13 53 56-10-29 54 39 44Z"/>
      <path fill="var(--light)" d="m131 155 54 14-18 10zm132 0-56 15 23 10Z"/>
      <path fill="var(--ink)" d="m110 114 38-89 48 16 50-16 39 87 69 26H46Z"/>
      <path fill="var(--mid)" d="m125 96 143-5 9 19-160 8Zm13 91 54 63-66-43Zm125 0-57 62 66-48Z"/>
      <path fill="var(--shine)" d="m207 98 35-2 5 13-35 1Z"/>
    </g>
    <g v-else-if="mode==='gift'" transform="rotate(-11 200 145)">
      <path fill="var(--ink)" d="M103 89h194v136H103z"/>
      <path stroke="var(--ink)" stroke-width="14" d="M200 91C82 81 149-54 200 91 256-52 317 88 200 91Z"/>
      <path fill="var(--mid)" d="M113 107h174v109H113Z"/>
      <path fill="var(--ink)" d="M88 86h224v58H88Z"/>
      <path fill="var(--light)" d="M97 95h206v34H97Z"/>
      <path fill="var(--shine)" d="M179 91h42v129h-42Z"/>
      <path fill="var(--ink)" d="m197 78 28 25-28 27-25-27Z"/>
    </g>
    <g v-else>
      <path fill="var(--ink)" d="m185 43 19-33 14 37-19 27Zm-76 116-7-58-32-25 60 4 29 39 43-56 44 56 33-39 58-4-32 25-10 58-25 63-68 8-67-9Z"/>
      <path fill="var(--mid)" d="m117 95 29 35 34 24-31 10zm173 0-29 35-34 24 31 10Z"/>
      <path fill="var(--shine)" d="m202 96 22 36-22 48-21-48Zm-58 93 59 14 58-14-3 19-56 6-54-6Z"/>
    </g>
  </svg>
</template>
