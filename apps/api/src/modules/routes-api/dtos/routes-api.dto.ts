import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  ValidateNested,
} from 'class-validator';

export class LatLonDto {
  @IsLatitude()
  lat!: number;

  @IsLongitude()
  lon!: number;
}

/** POST /api/v1/route — route with geometry between waypoints */
export class RouteDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => LatLonDto)
  waypoints!: LatLonDto[];
}

/** POST /api/v1/matrix — N×N matrix of durations (s) */
export class MatrixDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LatLonDto)
  points!: LatLonDto[];
}

/** POST /api/v1/optimize — the jewel: send points, get optimal sequence */
export class OptimizeDto {
  @ValidateNested()
  @Type(() => LatLonDto)
  origin!: LatLonDto;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => LatLonDto)
  stops!: LatLonDto[];

  /** 'optimal' = exact Held-Karp (≤15 stops); default 'heuristic' */
  @IsIn(['heuristic', 'optimal'])
  @IsOptional()
  strategy?: 'heuristic' | 'optimal';

  /** default true: journey ends back at origin (cycle) */
  @IsIn([true, false])
  @IsOptional()
  returnToOrigin?: boolean;
}

export class RateLimitDto {
  @IsNumber()
  @IsOptional()
  windowMs?: number;
}
