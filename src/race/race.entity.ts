import {
  Entity,
  Property,
  OneToMany,
  Cascade,
  Collection,
  Rel,
  DateTimeType,
  ManyToOne,
  Formula,
  IntegerType,
} from '@mikro-orm/mysql';
import { BaseEntity } from '../shared/baseEntity.js';
import { Combination } from '../combination/combination.entity.js';
import { RaceUser } from '../race-user/race-user.entity.js';

@Entity()
export class Race extends BaseEntity {
  @Property({ type: DateTimeType, nullable: false })
  raceDateTime!: Date;

  @Property({ type: DateTimeType, nullable: false })
  registrationDeadline!: Date;

  @ManyToOne(() => Combination, { nullable: false })
  combination!: Rel<Combination>;

  @OneToMany(() => RaceUser, (raceUser) => raceUser.race, {
    cascade: [Cascade.ALL]
  })
  raceUsers = new Collection<RaceUser>(this);

  // Lazy: solo se calcula cuando se pide en populate. IntegerType porque
  // MySQL devuelve count(*) de una subquery como string. Los nombres race_user
  // y race_id son los que genera el naming strategy por defecto de MikroORM.
  @Formula(
    (alias) => `(select count(*) from race_user ru where ru.race_id = ${alias}.id)`,
    { type: IntegerType, lazy: true },
  )
  registeredCount?: number;
}
