/* Zbiera dźwięk z mikrofonu po 0,1 s i podaje go wprost do ucho.js, z pominięciem ekranu. */
class Mikrofon extends AudioWorkletProcessor {
  constructor() {
    super();
    this.box = new Float32Array(Math.round(sampleRate / 10));
    this.n = 0;
    this.port.onmessage = e => { if (e.data) this.to = e.data; else this.n = 0; };             // null: mikrofon otwarty od nowa, stara resztka się nie liczy
  }
  process([[x]]) {
    if (!x || !this.to) return true;
    for (let i = 0; i < x.length; i++) {
      this.box[this.n++] = x[i];
      if (this.n === this.box.length) {
        this.to.postMessage({ co: 'dźwięk', x: this.box, rate: sampleRate, kiedy: Date.now() });
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('mikrofon', Mikrofon);
