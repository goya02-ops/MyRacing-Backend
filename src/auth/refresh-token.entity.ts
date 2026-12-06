import {
  Entity,
  Property,
  ManyToOne,
  DateTimeType,
  type Rel,
} from '@mikro-orm/mysql';
import { BaseEntity } from '../shared/baseEntity.js';
import { User } from '../user/user.entity.js';

@Entity()
export class RefreshToken extends BaseEntity {
  @Property({ type: 'string', unique: true, nullable: false })
  tokenHash!: string;

  @Property({ type: DateTimeType, nullable: false })
  expiresAt!: Date;

  @ManyToOne(() => User, { nullable: false, deleteRule: 'cascade' })
  user!: Rel<User>;
}
