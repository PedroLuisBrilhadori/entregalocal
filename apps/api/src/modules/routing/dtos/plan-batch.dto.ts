import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class PlanBatchDto {
  @IsUUID()
  companyId!: string;

  /** batch couriers (K from sweep; 1..10) */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  courierIds!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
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
