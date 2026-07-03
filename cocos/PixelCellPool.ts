import {
  Color,
  Node,
  NodePool,
  Sprite,
  SpriteFrame,
  UITransform,
  Vec3,
} from 'cc';

export class PixelCellPool {
  private readonly pool = new NodePool();
  private readonly active: Node[] = [];

  constructor(
    private readonly spriteFrame: SpriteFrame,
    private readonly parent: Node,
  ) {}

  acquire(
    position: Readonly<Vec3>,
    size: number,
    color: Readonly<Color>,
    cellIndex: number,
  ): Node {
    const node = this.pool.size() > 0 ? this.pool.get()! : this.createNode();
    node.parent = this.parent;
    node.active = true;
    node.setPosition(position);
    node.setSiblingIndex(this.active.length);
    node.name = `pixel-cell-${cellIndex}`;

    const transform = node.getComponent(UITransform)!;
    transform.setContentSize(size, size);

    const sprite = node.getComponent(Sprite)!;
    sprite.spriteFrame = this.spriteFrame;
    sprite.color = color;

    this.active.push(node);
    return node;
  }

  releaseAll(): void {
    while (this.active.length) {
      const node = this.active.pop()!;
      node.removeFromParent();
      node.active = false;
      this.pool.put(node);
    }
  }

  clear(): void {
    this.releaseAll();
    this.pool.clear();
  }

  private createNode(): Node {
    const node = new Node('pixel-cell');
    node.addComponent(UITransform);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.type = Sprite.Type.SIMPLE;
    sprite.spriteFrame = this.spriteFrame;
    return node;
  }
}
