import {skinIndex} from '../../shared/skins';
import { refreshCards } from './card-cache';
import { validCard, type Card } from '../../shared/cards.ts';
import { endpoints } from './config.ts';
import { CAST, POWERS } from '../../shared/powers.ts';
// 双色版画风剪影，用同一张图绘制选手卡、战斗头像和必杀技横幅。
const inkLayers = [
  // 每项是头部剪影、亮色块、面部装饰，以及衣装。
  [
    'M153 228L106 200 137 201 75 129 152 160 115 69 185 122 183 40 223 99 281 18 278 83 372 42 332 108 389 93 324 166 314 210 268 231Z',
    'M133 103L199 150 172 141 199 174ZM206 81L228 123 259 70 224 157ZM277 105L342 63 301 122 323 112 265 164 282 120 247 141Z',
    '<g transform="rotate(-12 244 175)"><rect x="154" y="144" width="181" height="54" rx="15" fill="P" stroke="K" stroke-width="8"/><path d="M162 153h83l-16 34h-53zm93 0h71l-11 34h-55z" fill="K"/><path d="M172 158h45l-28 18h-9zm96 0h42l-29 18z"/><path d="M163 157h-15v27h15z"/></g>',
    'M98 260L201 331 196 309 261 377 299 320 369 277 308 360 364 329 290 417 150 355Z',
  ],
  [
    'M160 258Q79 286 24 200 92 244 119 174 143 59 216 92 259 35 316 86 355 117 332 208L398 342 244 323 215 279Q98 366 45 282 115 312 160 258Z',
    'M242 95Q316 38 326 131 300 95 242 95M213 116Q149 115 130 204 164 152 213 116M143 255Q99 271 64 238 101 252 143 231M338 250L378 313 345 299Z',
    '<path d="M142 177Q203 179 242 72 266 151 354 190L285 139 278 172 247 144 193 184Z" fill="K"/><circle cx="134" cy="143" r="66" fill="none" stroke="P" stroke-width="9"/><circle cx="134" cy="143" r="39" fill="K"/><path d="M118 141L147 128 132 158Z"/><path d="M195 209L216 278 183 245ZM315 197L332 251 314 240Z" />',
    'M82 338L205 289 195 330 251 402 310 326 313 300 358 319 287 418 236 436Z',
  ],
  [
    'M165 250L114 177 139 186 97 136 134 132 119 86 196 84 235 46 305 80 362 62 341 121 364 147 328 201 327 259 221 217Z',
    'M127 106L217 156 166 133 149 135ZM210 91L240 64 304 94 256 94 239 123ZM281 118L342 81 304 138 315 107Z',
    '<path d="M143 179L221 167 246 186 303 134 359 151 313 233 241 279Z" fill="K" stroke="P" stroke-width="5"/><path d="M164 185L216 178 233 195 193 203ZM257 188L305 151 344 157 304 187Z"/><path d="M195 212L232 205 236 252ZM264 197L304 190 256 255Z" fill="P"/><path d="M258 159L276 113 269 164 251 180Z" />',
    'M115 292L221 370 250 421 167 353ZM268 383L350 294 335 335 267 422Z',
  ],
  [
    'M149 267Q85 244 130 189 94 159 136 130 117 70 195 93 218 45 262 79 330 42 326 106 386 96 346 181 360 243 311 248L224 211Z',
    'M127 155Q128 115 180 133L161 105 213 133Q170 128 127 155M222 96Q253 62 283 97 260 85 222 96M271 141Q353 83 334 133L313 116Z',
    '<path d="M141 226C86 54 351 -12 348 198" fill="none" stroke="P" stroke-width="12"/><g stroke="K" stroke-width="8"><circle cx="147" cy="216" r="41" fill="P"/><circle cx="147" cy="216" r="29"/><circle cx="344" cy="194" r="26"/></g><path d="M124 214h10l6-18 10 39 6-20h14" fill="none" stroke="K" stroke-width="6"/><path d="M256 115l11 17 20-5-12 16 10 19-20-9-15 14 4-22-18-10 18-2Z" fill="P"/>',
    'M25 375L122 318 185 358 150 359 201 412 153 396 84 367ZM236 338L270 373 344 304 305 392Z',
  ],
  [
    'M161 254Q105 206 136 120L196 91Q134 18 223 30 284 5 289 69L328 112 343 194 272 216 196 212Z',
    'M189 71Q162 39 199 41L232 69 205 52ZM218 99L269 42 248 91 273 79 307 131 256 106 199 164ZM151 153L177 115 184 137Z',
    '<path d="M136 161Q250 104 328 131L342 160 226 162 151 199Z" fill="P" stroke="K" stroke-width="7"/><path d="M223 148L290 131 258 154ZM148 174L73 158 123 188 57 218 155 196Z"/><path d="M211 234L253 214 305 221 259 284Z" fill="K"/><path d="M213 241L245 224 232 246Z"/>',
    'M54 336L90 267 142 259 187 286 211 346 164 322 179 333 115 316 102 364ZM313 311L381 272 414 314 347 329 339 390 296 353Z',
  ],
  [
    'M138 237L29 153 126 166 46 84 168 133 163 72 212 108 323 71 310 102 372 116 296 206Z',
    'M73 110L188 151 186 116 231 137 299 99 256 146 297 141 229 184Z',
    '<path d="M59 133L337 151 315 184 214 208 141 177Z" fill="P" stroke="K" stroke-width="7"/><path d="M85 148L277 159 213 189 208 167ZM309 154L327 154 290 179Z" /><path d="M163 211L119 177 138 213 47 203 138 224Z" fill="P"/>',
    'M345 281L245 369 193 333 24 308 173 314 263 341ZM40 342L192 361 235 405Z',
  ],
  [
    'M118 334L95 271Q145 202 135 149 151 84 210 89 266 59 319 106 336 127 333 218 380 289 360 324 389 365 260 357Z',
    'M160 152Q164 87 239 110 182 111 160 152M253 104Q320 85 322 154L289 122ZM142 241L126 287 163 320Z',
    '<path d="M144 194L164 141 312 122 333 162 276 167 268 148 265 169 206 177 198 159 188 185Z" fill="K"/><path d="M121 112L184 145 341 86 190 148 125 148ZM143 145L71 254 154 163 164 284 173 156Z"/><circle cx="161" cy="142" r="15" fill="P"/><g fill="none" stroke="P" stroke-width="3"><path d="M55 157L390 285 120 340 425 144M58 279L408 212 71 384"/></g>',
    'M108 297Q220 322 300 414L188 377ZM239 331L318 286 256 351Z',
  ],
  [
    'M140 236L83 123 147 158 104 43 189 109 206 61 251 104 302 68 304 104 379 33 337 172 368 147 310 240Z',
    'M108 54L180 161 160 150ZM203 85L267 149 209 123ZM304 145L367 61 331 141 340 92Z',
    '<path d="M185 205L237 194 260 210 319 174 298 231 249 291Z" fill="K"/><path d="M200 209L226 264 242 249 250 276 265 242 280 249 304 201 264 222 249 242 228 222Z"/><path d="M248 98L264 135 254 175 240 133Z" fill="P"/>',
    'M43 239L192 322 253 402 116 306 124 329ZM270 367L319 295 433 214 365 303 381 299Z',
  ],
  [
    'M135 218L110 165 132 121 101 115 159 86 131 68 182 68Q132 0 218 13L248 46 240 62 301 48 281 71 363 87 332 103 357 159 318 206 314 155 215 137 158 183 167 238Z',
    'M120 125L205 93 311 97 340 119 210 114 142 151ZM134 134L1 44 33 96 1 91 153 164 9 180 53 198 20 223 158 163Z',
    '<path fill="K" d="M144 149L262 112 201 163 212 135 174 193 155 181ZM181 178L241 193 232 197ZM276 188L319 164 310 181Z"/><path fill="P" d="M211 251L278 241 261 281 247 288Z"/><path fill="K" d="M213 250L275 238 270 247Z M264 471L313 341 295 281 378 241 383 320 453 401 443 480Z"/><path d="M298 301L350 273 378 284 360 311 323 310 367 321 350 336 305 329ZM241 373H300V382H241ZM223 413H280V421H223Z"/><path fill="P" stroke="#111321" stroke-width="7" d="M330 315L313 267 318 211 344 196 366 201 389 192 435 230 425 286 390 338Z"/><path fill="K" d="M315 249L363 231 401 247 371 247 380 268 363 245ZM361 201L350 234 348 203ZM389 196L380 236 373 225ZM409 216L400 239 395 227ZM324 277L400 297 328 287ZM339 300L403 305 394 313Z"/>',
    'M116 278L219 320 269 351 243 358 145 327ZM272 346L318 315 283 361 246 480 235 480Z',
  ],
  [
    'M125 250L86 172 118 143 102 78 174 111 211 42 242 102 311 62 300 121 372 103 335 178 354 235 286 268Z',
    'M128 114L190 149 170 139ZM222 91L254 58 276 113 242 132ZM300 129L356 91 319 157Z',
    '<path d="M132 173L215 150 259 171 321 142 347 179 291 222 216 238 151 211Z" fill="P" stroke="K" stroke-width="7"/><path d="M162 184L215 169 239 187 199 202ZM270 183L318 163 300 197Z"/><path d="M205 235L251 223 276 239 241 269Z" fill="P"/><path d="M345 183L402 146 389 194 350 220Z" fill="K"/>',
    'M78 340L190 294 242 354 200 397 125 369ZM266 337L355 287 405 330 323 400Z',
  ],
  [
    'M114 245Q77 175 122 109L94 75 171 90Q229 21 316 80L377 57 351 115Q380 174 326 248L313 193 256 151 167 207 156 273Z',
    'M105 87L170 111 135 118ZM146 148Q221 54 303 88L247 91 218 134 216 107ZM328 103L365 70 337 117ZM125 161L139 233 116 201Z',
    '<path d="M158 161Q226 67 322 124L359 167 304 141 260 185 268 140 198 180 224 136 148 199Z" fill="K"/><path d="M186 235L222 209 262 227 303 202 317 222 269 286 241 294Z" fill="K"/><path d="M203 236L245 254 301 220 265 261 241 269Z"/><path d="M117 115L154 147 125 187 91 150Z M335 91L363 118 339 149 312 121Z" fill="P" stroke="K" stroke-width="6"/><path d="M122 127L140 148 124 172 106 149ZM339 104L350 119 339 135 326 120Z"/>',
    'M74 350L188 296 229 368 167 336 111 390ZM270 357L367 286 323 347 385 326 287 416 236 436ZM145 375L192 387 237 433 180 407Z',
  ],
  [
    'M99 337Q41 295 104 203L96 62 165 103Q198 42 279 73L356 42 349 132Q395 177 347 244L425 328 312 304 266 228 163 233 133 322 64 369Z',
    'M109 88L160 128 129 172ZM335 72L318 138 291 107ZM109 245L71 308 127 279ZM345 175L337 236 383 288 342 274Z',
    '<path fill="K" d="M122 185L160 110 212 85 292 86 349 173 281 132 251 173 215 133 168 196 175 154Z"/><path fill="P" stroke="K" stroke-width="6" d="M126 89L199 122 230 45 265 105 335 58 302 143 241 166 163 141Z"/><path fill="#12775c" d="M205 119L231 72 261 116 240 153ZM138 180L176 218 147 245 119 212ZM310 191L342 167 348 207 315 227Z"/><path fill="P" d="M149 199L165 218 143 223ZM325 204L339 178 340 196Z"/><path fill="K" d="M179 211L207 221 188 224ZM284 209L309 193 303 209Z"/>',
    'M85 329L97 291 157 315 146 274 246 350 324 264 319 312 392 282 364 340 409 316 305 400 259 428 109 342Z',
  ],
  // 火焰：焰冠、火星和炭火面罩
  [
    'M149 244Q67 202 104 91Q111 144 147 141Q116 66 210 17Q177 65 219 95Q224 45 298 9Q260 70 304 93L348 41Q331 106 366 111Q377 202 307 242Z',
    'M152 184Q92 160 113 123Q123 157 152 148ZM175 133Q135 91 191 52Q170 92 207 112ZM240 101Q246 63 271 53L263 90 300 112ZM323 174L347 111 347 148Z',
    '<path fill="K" d="M149 155L197 100 279 84 323 146 273 123Q271 156 238 176L242 140 205 165 212 138Z"/><path d="M188 220L238 238 251 223 269 246 301 216 273 265 251 275 224 257Z"/><path fill="P" d="M244 269Q228 252 242 243L252 256 264 248 257 268ZM92 125L69 92 94 102ZM334 80L362 25 357 61Z"/>',
    'M93 287Q160 320 175 371L172 325Q243 351 242 435Q198 373 173 394L188 421ZM271 415Q286 352 362 319L329 366 396 344Q321 384 271 415Z',
  ],
  // 雷电：折线护目镜和绝缘耳罩
  [
    'M150 227L106 191 131 166 69 136 138 118 62 75 196 87 149 32 276 63 318 31 309 78 377 76 335 123 351 163 314 221Z',
    'M92 88L218 111 154 112ZM168 47L284 74 203 79ZM293 115L348 87 316 122Z',
    '<path fill="K" stroke="P" stroke-width="6" d="M146 161L250 173 338 144 317 211 277 221 250 199 229 218 172 206Z"/><path d="M163 174L243 184 206 202ZM266 184L323 160 306 195Z"/><path stroke="K" stroke-width="5" fill="P" d="M276 57L207 148 246 136 230 181 305 103 266 113Z"/><path fill="K" d="M126 141H166V218H126Z"/><path d="M139 152H154V205H139ZM236 235L269 244 250 252Z"/>',
    'M71 286L213 359 171 364 268 436 216 372 249 372ZM263 392L326 304 314 348 389 288 310 398 323 357Z',
  ],
  // 植物：双叶发髻和花簪
  [
    'M109 322Q35 266 126 152Q53 72 162 57Q220 10 240 82Q315 29 363 99Q399 157 333 171Q399 257 333 319L279 251 181 218Q187 290 109 322Z',
    'M110 117Q96 52 184 74Q124 76 110 117M147 153Q86 250 112 283L113 239 145 218ZM269 87Q346 41 361 125Q325 75 269 87M325 182Q374 247 339 280Z',
    '<path fill="K" d="M135 173Q169 58 299 94L338 173Q281 154 265 115Q252 166 188 173L217 135Z"/><g transform="translate(149 151)" stroke="K" stroke-width="5"><path fill="P" d="M0-18Q-28-68 4-66T17-16Q58-53 61-20T22 4Q69 33 40 45T6 22Q-1 78-24 53T-17 13Q-76 22-56-10T0-18Z"/><circle r="18"/></g><path d="M271 236Q284 210 306 212Q300 237 271 236M156 103Q136 49 83 47Q97 93 156 103"/><path fill="P" d="M131 204Q172 220 144 265Q115 227 131 204Z"/>',
    'M234 412Q133 414 113 330Q198 333 234 412M263 418Q250 339 367 303Q338 391 263 418M235 382Q170 342 189 300Q232 313 235 382',
  ],
  // 气流：高马尾、长羽和飘带
  [
    'M146 253Q92 193 150 115Q80 127 18 57Q94 87 141 56Q188 27 219 77Q319 40 358 163L330 243 314 154 194 184 168 267Q88 320 18 261Q96 277 146 253Z',
    'M67 81Q144 88 185 57L155 84 181 80Q127 113 67 81M153 189Q130 106 263 84Q175 123 153 189M296 106Q346 113 347 177Z',
    '<path fill="K" d="M164 124L252 74Q268 129 352 174Q271 157 245 142L251 167 216 147Q197 179 155 194Z"/><path fill="P" stroke="K" stroke-width="5" d="M165 185Q93 146 93 52L130 95 118 65 166 121 159 90 192 143ZM164 189Q89 188 54 152L104 154 91 135Z"/><path d="M113 100L173 169 153 158ZM293 214Q335 215 382 165Q345 222 293 222ZM390 192Q359 233 315 235Q355 222 390 192"/><path fill="P" d="M120 216Q120 281 44 299Q108 268 120 216"/>',
    'M86 304Q220 410 383 279Q329 372 240 373Q150 377 86 304M158 403Q270 432 374 354Q295 444 158 403',
  ],
  // 冰雪：寒晶、鸦喙与层叠羽领
  [
    'M121 268L95 176 135 175 92 79 177 115 147 38 221 86 261 22 291 92 371 49 334 145 366 146 319 264 267 244 185 229Z',
    'M110 105L183 141 157 150ZM170 69L227 104 219 123ZM239 92L260 42 268 99ZM310 124L348 81 331 128ZM120 191L158 216 144 252Z',
    '<path fill="K" d="M144 153L243 97 330 134 313 158 272 149 240 178 206 147 162 180ZM171 214L232 207 255 187 281 213 322 202 285 264 255 307 211 257Z"/><path fill="P" d="M253 199L274 221 254 285 238 220ZM205 99L247 66 270 112 244 155Z"/><path d="M253 199L254 285 238 220ZM247 66L244 155 270 112ZM189 224L223 220 234 261ZM312 215L287 224 276 260Z"/>',
    'M65 271L161 317 133 259 243 383 159 342 183 407ZM262 394L328 274 331 329 398 258 356 353 399 335 300 428 327 363Z',
  ],
  // 钢铁：铆接面甲和重型护肩
  [
    'M113 230V103L184 53H291L356 105V223L308 278H161Z',
    'M119 126V107L189 63H284L332 99 288 83H195ZM135 137L213 91 191 124ZM273 92L337 119 325 135Z',
    '<path fill="K" stroke="P" stroke-width="6" d="M118 154L213 144 244 164 276 143 350 148 334 224 310 228 290 280 244 301 188 273 166 225 129 216Z"/><path d="M147 169L229 181 241 199 159 190ZM260 198L277 174 330 162 318 185ZM185 227L242 212 303 226 284 261 240 282 201 258Z"/><path fill="K" d="M199 234L215 229 222 259 209 253ZM234 226H250V268H234ZM271 229L288 233 276 254 264 260Z"/><g fill="P"><circle cx="136" cy="197" r="7"/><circle cx="329" cy="201" r="7"/></g>',
    'M40 364L73 291 141 304 183 348 171 396 113 365ZM269 394L357 288 413 322 446 390 396 349 341 373 305 421ZM202 365H254L236 433Z',
  ],
  // 视觉：尖耳、单眼瞄镜与胡须纹
  [
    'M125 251L84 215 119 184 85 32 204 91 270 86 369 22 355 170 386 194 352 206 369 240 281 214 193 238 133 276Z',
    'M104 58L181 105 135 149ZM346 57L336 151 295 102ZM209 92L223 135 241 91ZM252 94L252 130 281 90Z',
    '<path fill="K" d="M128 165L217 111 321 117 341 168 267 145 241 176 228 133 177 168Z"/><g transform="translate(203 190)" stroke="K"><circle r="48" fill="P" stroke-width="7"/><circle r="33" stroke-width="5"/><path d="M-27 0Q0-32 27 0Q0 32-27 0Z" fill="K"/><path d="M0-13L5 0 0 13-5 0Z" fill="P"/></g><path stroke="K" stroke-width="6" d="M157 224L76 215M160 236L82 253M309 218L386 199M314 230L382 235"/><path d="M236 239L267 237 252 250Z"/>',
    'M106 295L199 334 235 383 273 342 350 314 290 370 241 431 184 370ZM379 361L326 415 342 376Z',
  ],
  // 生命转移：礼帽、双向脉冲和倒置水滴
  [
    'M149 241L114 143 51 139 102 111 151 103 140 28 310 41 324 105 407 127 330 150 312 238 247 199Z',
    'M158 50L222 55 177 62 175 88ZM154 90L320 96 324 117 158 114ZM75 135L185 117 359 130 196 131Z',
    '<path fill="K" d="M84 139Q199 113 388 133L321 145 254 167 230 153 154 177Z"/><path fill="P" stroke="K" stroke-width="6" d="M163 206L226 227 249 213 321 201 291 264 252 302 203 270Z"/><path fill="K" d="M250 226Q217 260 250 274Q282 260 250 226"/><path d="M196 244L223 245 238 260 251 240 261 255 276 236 305 233 277 242 262 268 251 253 239 272 219 251Z"/><path fill="P" d="M133 192Q103 235 133 245Q163 235 133 192"/>',
    'M61 336L148 310 231 410 220 367 250 341 272 375 251 444 191 386 155 378ZM277 411L357 284 364 328 398 316Z',
  ],
  // 炮弹：猎手宽檐帽和弹匣围巾
  [
    'M105 224L147 161 55 142 16 97 146 115 176 34 227 56 305 34 337 110 438 63 404 126 338 163 337 217 311 257 170 218Z',
    'M155 105L329 94 335 118 152 129ZM184 80L191 49 222 71 281 55 233 81ZM39 112L101 127 146 131 93 137ZM341 131L419 81 393 119Z',
    '<path fill="K" d="M78 139L315 119 396 129 292 167 152 179ZM161 217L202 212 246 240 313 211 355 259 276 336 171 279Z"/><path d="M182 228L253 254 321 221 259 272ZM192 248L254 281 292 267 254 309Z"/><path fill="P" d="M270 107L287 73 310 98 293 129ZM134 186L156 181 169 215 144 221ZM149 231L172 224 183 251 162 261Z"/><path fill="K" d="M280 104L289 86 300 99 292 116Z"/>',
    'M83 313L139 291 206 389 185 383ZM333 290L365 310 270 457 238 431ZM368 337L395 354 340 414 323 405Z',
  ],
  // 空间交换：双环、对向箭头与分色刘海
  [
    'M149 282Q96 219 115 155Q64 140 84 84Q123 33 169 85Q234 39 311 89Q366 49 392 98Q411 155 351 164Q374 240 316 292L297 221 169 199Z',
    'M148 177Q110 101 228 79L178 107 201 98ZM270 90Q357 99 325 169ZM125 182L148 223 144 254ZM318 239L343 189 339 228Z',
    '<g fill="none" stroke="P" stroke-width="10"><circle cx="128" cy="117" r="35"/><circle cx="353" cy="119" r="34"/></g><path fill="K" d="M149 171L165 120 285 90 335 148 274 140 233 170 244 135 179 179Z"/><path fill="P" d="M196 115L260 86 236 127 201 153 219 121Z"/><path d="M108 188L136 154 136 175 181 175 181 197 136 197 136 220ZM300 239H336V218L371 249 336 279V260H300Z"/><path fill="P" d="M179 202L170 246 159 203ZM284 245L268 260 239 257Z"/>',
    'M103 314L182 346 165 317 236 375 159 379 182 366 106 345ZM374 346L298 386 323 390 245 422 286 355 285 374 366 325Z',
  ],
  // 存在消除：断层兜帽和负形圆环
  [
    'M66 325L121 208 90 213 123 164 109 149 150 74 240 24 323 76 352 153 379 168 349 178 393 301 309 267 222 188 145 284Z',
    'M125 155L166 83 236 50 182 100 164 154ZM265 63L316 89 345 166 307 121ZM114 237L141 212 98 302ZM335 191L371 266 341 241Z',
    '<path fill="K" d="M132 189L176 120 250 86 320 139 338 207 291 273 248 302 183 264Z"/><path fill="P" d="M163 173L243 192 225 201 176 189ZM273 191L324 167 307 190 278 199Z"/><path fill="none" stroke="P" stroke-width="7" d="M235 230A19 19 0 1 0 266 248M267 237A19 19 0 0 0 246 227"/><path d="M80 167H208L154 175H82ZM271 152H392L359 160H290ZM101 227H196L165 235H74ZM273 208H375L366 218H296ZM169 290L252 310 180 303Z"/>',
    'M90 304L179 352 130 338 205 389 97 340ZM282 378L390 297 355 349 413 331 296 386 337 345ZM119 429H231L185 439Z',
  ],
  // 时迁：刻度表盘、发带和沙漏
  [
    'M91 300Q157 223 109 165Q89 112 169 78Q202 21 283 65Q394 53 342 164L388 201 356 202Q401 261 351 316Q357 276 303 257L186 209 158 304 121 274Z',
    'M143 159Q106 107 209 86L172 103ZM196 78Q217 35 286 83ZM271 105Q347 49 346 113Q319 87 271 105M317 208L365 259 348 217ZM107 279L135 218 137 253Z',
    '<path fill="K" d="M154 168Q184 73 313 103L346 188Q281 164 276 127Q239 175 195 178L220 135Z"/><g transform="translate(153 159)"><circle r="55" fill="K"/><circle r="43" fill="P"/><circle r="37" stroke="K" stroke-dasharray="3 16.37" stroke-width="9" fill="none"/><path d="M-22 15L0 0V-29" stroke="K" stroke-width="7" fill="none"/><circle r="7"/></g><path fill="P" d="M306 202H343L329 224 343 248H306L320 224Z"/><path d="M314 210H335L324 223ZM315 241L325 230 334 241ZM196 82Q115 7 101 43Q114 86 196 82"/>',
    'M115 316Q192 413 352 304Q299 405 172 376ZM175 402L236 419 304 386 244 454Z',
  ],
  // 人影调换：双层侧影、偏锋斗笠与半面阴阳
  [
    'M60 178L112 126 172 98 226 31 281 101 360 144 407 204 345 187 366 271 310 242 261 206 166 265 144 217 67 255 126 182Z',
    'M89 161L221 56 175 126ZM238 67L367 172 315 145ZM231 78L260 137 197 122ZM93 224L154 189 135 219Z',
    '<path fill="K" d="M53 178L162 133 253 124 350 151 414 205 275 171 260 218 315 205 291 256 252 299 205 272 171 220 203 165Z"/><path fill="P" d="M88 166L191 135 280 141 161 146ZM171 183L234 199 211 202 181 194ZM275 192L322 177 301 195 277 199Z"/><path d="M243 159Q217 201 258 230Q280 250 248 286L209 263 182 218 224 226 240 208 196 176ZM321 119L390 164 362 151 336 168Z"/><path fill="K" d="M196 191L231 200 210 206ZM213 244L246 249 231 256Z"/><path fill="P" d="M133 163L142 249 118 274 125 186ZM336 195L360 250 344 282Z"/>',
    'M70 293L231 365 179 320 243 353 177 386ZM277 388L364 290 336 353 419 307 313 410 329 368Z',
  ],
];
export function printPortrait(index: number, color: string, legendary = false) {
  if (!inkLayers[index]) {
    const number = String(index + 1).padStart(2, '0');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480">
      <rect width="480" height="480" fill="#15182c"/>
      <path d="M0 0H480L0 370Z M480 480H100L480 180Z" fill="${color}" opacity=".34"/>
      <circle cx="240" cy="179" r="118" fill="#111426" stroke="${color}" stroke-width="8"/>
      <text x="240" y="223" fill="${color}" font-family="sans-serif" font-weight="900" font-size="132" text-anchor="middle">${number}</text>
      <path d="M20 480L58 380L203 314H277L422 380L460 480" fill="${color}"/>
    </svg>`;
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }
  const [hair, shine, details, coat] = inkLayers[index];
  let body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="840" height="840">
  <defs><pattern id="dots" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(26)"><circle cx="2" cy="2" r="1.2" fill="#101221"/></pattern></defs>
  <rect width="480" height="480" fill="#f5efdf"/><circle cx="242" cy="235" r="184" fill="${color}"/><circle cx="243" cy="232" r="194" fill="none" stroke="${color}" stroke-width="2"/>
  <path d="M0 129L200 0H0ZM0 175L325 0 0 220ZM480 389L332 480H480ZM338 408L480 155V480Z" fill="url(#dots)" opacity=".45"/>
  <path d="M0 338L477 85 416 128 467 114 63 351 142 287ZM33 236L115 184 78 215Z" fill="${color}"/>
  <g transform="rotate(-6 240 220)" fill="#111321">
  <path d="${hair}"/>
  <path d="M191 193Q206 273 156 294L125 274 68 262 87 311 3 388 -70 548H529L465 378 391 319 398 257 300 281 283 197Z"/>
  <path d="M137 193L168 165 171 142 263 108 326 142 316 212 301 241 254 293 198 266 166 225Z" fill="#f6f0db" stroke="#111321" stroke-width="6"/>
  <path d="M158 189L194 221 191 190 226 168 229 202 261 168 273 214 260 225 272 236 272 226 287 219 278 188 307 166 306 219 270 275 301 237 319 165 287 127 167 155Z" fill="${color}"/>
  <path d="M199 243L247 216 312 226 299 250 256 299 197 268ZM177 182L243 193 226 209 201 207ZM279 188L319 172 303 201 285 202Z"/>
  <path d="M195 191L220 197 227 202 207 201ZM294 191L308 183 300 195Z" fill="#fffdf3"/>
  <path d="M213 201L238 214 202 211ZM276 209L306 201 297 206ZM173 149L232 151 167 173Z" />
  <path d="${shine}" fill="${color}"/>
  <path d="M141 260L215 307 297 295 356 267 303 337 242 356 119 296Z" fill="${color}"/>
  <path d="M155 294L263 337 309 321 237 319ZM33 401L130 364 80 418 171 393 205 463 91 482Z" />
  <path d="${coat}" fill="${color}"/>
  <path d="M43 397L113 327 138 340 106 339ZM249 329L161 296 239 314 313 302ZM294 425L370 329 391 351 371 343ZM38 418L113 390 57 439ZM254 241L285 231 259 236Z" fill="#faf4e4"/>
  <g fill="${color}">${details.replace(/"P"/g, '"#faf4e4"').replace(/"K"/g, '"#111321"')}</g></g>
  <path d="M0 364L197 316 24 392 133 373 0 436ZM326 360L480 246V269Z" fill="#f6f0df"/>
  <path d="M0 407L264 345 0 436ZM364 356L480 292V328Z" fill="${color}"/>
  <path d="M0 399L127 322 0 356ZM460 387L347 458 480 429Z" fill="url(#dots)"/>
  </svg>`;
  if (legendary) {
    const tint = ['#ffcb7a','#b6a3ff','#84fff9','#ff92bb','#a7dfff'][index % 5];
    const stars = Array.from({length:18},(_,n) => {
      const x = 88 + ((n*131 + index*31) % 300), y = 34 + ((n*61 + index*11) % 276);
      if (x > 158 && x < 324 && y > 124 && y < 260) return '';
      return `<path transform="translate(${x} ${y}) scale(${n%3===0 ? 1 : .42})"
        fill="#fff3bb" d="M0 -12L2 -2 10 0 2 2 0 12 -2 2 -10 0 -2 -2Z"/>`;
    }).join('');
    const defs = `<linearGradient id="sky" x2=".4" y2="1"><stop stop-color="#0d1133"/><stop offset="1" stop-color="#44488b"/></linearGradient>
      <linearGradient id="prism" x1="0" y1="0" x2=".8" y2="1">
      <stop stop-color="#fff3bc"/><stop offset=".34" stop-color="${color}"/><stop offset=".7" stop-color="${tint}"/><stop offset="1" stop-color="#916bff"/></linearGradient>
      <linearGradient id="ink" x2="0" y2="1"><stop stop-color="#363675"/><stop offset=".5" stop-color="#090d26"/><stop offset="1" stop-color="#1e2445"/></linearGradient>`;
    body = body.replaceAll('fill="' + color + '"','fill="url(#prism)"')
      .replace('fill="#f5efdf"','fill="url(#sky)"').replace('fill="#111321"','fill="url(#ink)"')
      .replace('</defs>',defs+'</defs>').replace('<path d="'+hair+'"/>','<path d="'+hair+'" stroke="#ffe4a5" stroke-width="3"/>')
      .replace('</svg>', `<g fill="none" stroke="#ffedb4" stroke-width="3">
        <path d="M88 111L131 65 169 87 228 20 337 89 385 67 419 125M115 252L144 283 180 295M301 284L353 258 377 219"/>
        <path d="M105 174L127 198 118 215 98 194ZM356 138L372 107 389 138 371 167Z" fill="${color}"/>
        <path d="M153 291L221 323 304 305 253 367Z" fill="#14182e"/>
        <path d="M211 315L240 281 269 315 240 353Z" fill="url(#prism)"/></g>
        ${stars}</svg>`);
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(body);
}

type Portrait = (typeof CAST)[number] & {
  image: HTMLImageElement;
  index: number;
  url: string;
  custom?: boolean;
  revision: number;
  zoom: number;
  cx: number;
  cy: number;
};
import { asset } from './dispatch/assets';
export const artUrl=(power:number,tier:number)=>import.meta.env.MODE==='dispatch'?asset('/looks/a'+skinIndex(power)+'-0.jpg'):'./looks/a'+skinIndex(power)+'-'+tier+'.jpg';
const players: Portrait[] = CAST.map((data, index) => {
  const url = artUrl(data.p,0);
  const image = new Image();
  image.onerror = () => {image.onerror=null;image.src=printPortrait(index,data.color)};
  image.src = url;
  return { ...data, index, image, url, revision: 0, zoom: 1, cx: 50, cy: 50 };
});
const skinCards=new Map<number,Portrait>();
export function skinCard(card: Portrait,tier=0) {
  if (!tier) return card;
  const key=card.p*5+tier;
  const saved=skinCards.get(key);
  if (saved && saved.revision === card.revision) return saved;
  const image=new Image(),url=artUrl(card.p,tier);
  image.onerror=()=>{image.onerror=null;image.src=printPortrait(card.index,card.color,tier===4)};
  image.src=url;
  const skin={...card,image,url,custom:false,zoom:1};
  skinCards.set(key,skin);
  return skin;
}
function paintPortrait(
  c: CanvasRenderingContext2D,
  card: Portrait,
  x: number,
  y: number,
  w: number,
  h: number,
  closeUp = false,
) {
  const img = card.image;
  if (!img.naturalWidth) return;
  const cut = card.custom ? 1 : closeUp ? 0.78 : 1;
  const sx = card.custom ? card.cx / 100 : 0.49,
    sy = card.custom ? card.cy / 100 : closeUp ? 0.31 : 0.38;
  const scale = (Math.min(img.naturalWidth / w, img.naturalHeight / h) * cut) / card.zoom;
  c.drawImage(
    img,
    (img.naturalWidth - w * scale) * sx,
    (img.naturalHeight - h * scale) * sy,
    w * scale,
    h * scale,
    x,
    y,
    w,
    h,
  );
}
const painted=new WeakMap<HTMLCanvasElement,Portrait>();
function fillCanvas(canvas: HTMLCanvasElement, card: Portrait, closeUp = false) {
  canvas.classList.add('portraitArt');
  painted.set(canvas,card);
  const render = () => painted.get(canvas)===card && paintPortrait(canvas.getContext('2d')!, card, 0, 0, canvas.width, canvas.height, closeUp);
  if (card.image.complete) render();
  else card.image.addEventListener('load', render, { once: true });
}
function cardLabel(p: number) {
  const c = players.find(v => v.p === p);
  return c ? [c.alias, c.ability].filter(Boolean).join(' · ') : POWERS[p].name;
}
async function applyCard(card: Card, replace=false) {
  if (!validCard(card)) throw Error('角色资料无效');
  const target = players.find(v => v.p === card.p)!;
  if (!replace && target.revision >= card.revision) return;
  const image = new Image();
  image.src = card.image || target.url;
  await image.decode();
  if (!replace && target.revision >= card.revision) return;
  Object.assign(target, {
    image, custom: !!card.image, revision: card.revision,
    alias: card.alias || CAST[target.index].alias,
    ability: card.ability,
  });
  window.dispatchEvent(new Event('cards-updated'));
}
let syncing=false;
async function syncCards() {
  if (!endpoints.profile || syncing || document.hidden) return;
  syncing = true;
  const initial=players.map(p=>p.revision);
  try {
    await refreshCards(endpoints.profile,async cards=>{
      for(const target of players){
        if(target.revision!==initial[target.index])continue;
        const card=cards.find(c=>c.p===target.p);
        if(card)await applyCard(card,true);
        else if(target.revision){
          const image=new Image();
          image.src=target.url;
          Object.assign(target,CAST[target.index],{image,revision:0,custom:false});
          window.dispatchEvent(new Event('cards-updated'));
        }
        initial[target.index]=target.revision;
      }
    });
  } catch {
    // Keep the most recent working portraits during a network outage.
  } finally {
    syncing = false;
  }
}
export { players, fillCanvas, paintPortrait, syncCards, applyCard, cardLabel };
