/** Domain entity representing a cuisine category in the 99 Store. */
export class Store99Cuisine {
  readonly id: string;
  readonly label: string;
  readonly imagesPath: string;

  constructor(p: { id: string; label: string; imagesPath: string }) {
    this.id = p.id;
    this.label = p.label;
    this.imagesPath = p.imagesPath;
  }
}
