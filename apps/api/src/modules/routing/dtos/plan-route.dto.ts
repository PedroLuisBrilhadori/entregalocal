import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class PlanRouteDto {
  @IsUUID()
  companyId!: string;

  @IsUUID()
  courierId!: string;

  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  orderIds!: string[];

  /** origin = store address */
  @IsLatitude()
  originLat!: number;

  @IsLongitude()
  originLon!: number;

  /** 'optimal' = exact Held-Karp (≤15 stops); default 'heuristic' (NN+2-opt) */
  @IsIn(['heuristic', 'optimal'])
  @IsOptional()
  strategy?: 'heuristic' | 'optimal';
}
