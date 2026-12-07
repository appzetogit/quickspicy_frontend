/** Domain entity representing a featured brand in the 99 Store. */
export class Store99Brand {
  readonly id: string;
  readonly label: string;
  readonly imageUrl: string;

  constructor(p: { id: string; label: string; imageUrl: string }) {
    this.id = p.id;
    this.label = p.label;
    this.imageUrl = p.imageUrl;
  }
}
